package com.ticking.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.ticking.PurchaseFlowTest;
import com.ticking.auth.domain.Role;
import com.ticking.catalog.domain.EventRepository;
import com.ticking.catalog.infrastructure.FlyerMigration;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Base64;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.mock.web.MockMultipartFile;

class FlyerTests extends PurchaseFlowTest {

    @Autowired
    private EventRepository events;

    @Autowired
    private FlyerMigration migration;

    @Test
    void anUploadedImageIsStoredAsWebpWithAThumbnail() throws Exception {
        Session session = signIn(admin);

        JsonNode flyer = upload(session, png(2000, 1000), 200);
        JsonNode again = upload(session, png(2000, 1000), 200);

        assertThat(again).isEqualTo(flyer);
        assertThat(flyer.get("url").asText()).matches("/api/files/flyers/[a-f0-9]{64}\\.webp");
        assertThat(sizeOf(flyer.get("url").asText())).containsExactly(1600, 800);
        assertThat(sizeOf(flyer.get("thumbnailUrl").asText())).containsExactly(400, 200);
    }

    @Test
    void onlyReasonableImagesAreAccepted() throws Exception {
        Session session = signIn(admin);

        upload(session, "not an image".getBytes(), 422);
        upload(session, gif(), 422);
        upload(session, new byte[2 * 1024 * 1024 + 1], 422);
        upload(session, png(9000, 1), 422);
        upload(signIn(createUser(Role.CUSTOMER)), png(10, 10), 403);
    }

    @Test
    void unknownFilesAreNotFound() throws Exception {
        mockMvc.perform(get("/api/files/flyers/{name}", "0".repeat(64) + ".webp"))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/files/flyers/{name}", "secret.txt")).andExpect(status().isNotFound());
    }

    @Test
    void aFlyerKeptInTheDatabaseMovesToStorage() throws Exception {
        String data = "data:image/png;base64," + Base64.getEncoder().encodeToString(png(20, 30));
        jdbc.sql("update events set flyer = ? where id = ?").params(data, eventId).update();
        assertThat(read(get("/api/events/{id}", eventId)).get("flyerUrl").isNull()).isTrue();

        migration.run(new DefaultApplicationArguments());

        assertThat(events.findById(eventId).orElseThrow().getFlyer()).startsWith("flyers/");
        assertThat(sizeOf(read(get("/api/events/{id}", eventId)).get("flyerUrl").asText()))
                .containsExactly(20, 30);
    }

    @Test
    void anEventKeepsThePracticalInformationItsOrganizerWrote() throws Exception {
        Session session = signIn(admin);
        JsonNode draft = read(authorized(get("/api/producer/events/{id}", eventId), session));
        var changed = (com.fasterxml.jackson.databind.node.ObjectNode) draft;
        changed.put("doorsOpen", "19:30").put("address", "Av. Figueroa Alcorta 7597").put("minimumAge", 16);

        mockMvc.perform(authorized(json(put("/api/producer/events/{id}", eventId), changed), session))
                .andExpect(status().isOk());

        JsonNode published = read(get("/api/events/{id}", eventId));
        assertThat(published.get("doorsOpen").asText()).isEqualTo("19:30");
        assertThat(published.get("address").asText()).isEqualTo("Av. Figueroa Alcorta 7597");
        assertThat(published.get("minimumAge").asInt()).isEqualTo(16);
    }

    private JsonNode upload(Session session, byte[] content, int expected) throws Exception {
        String body = mockMvc.perform(authorized(
                        multipart("/api/producer/flyers")
                                .file(new MockMultipartFile("file", "flyer.png", "image/png", content)),
                        session))
                .andExpect(status().is(expected))
                .andReturn()
                .getResponse()
                .getContentAsString();
        return objectMapper.readTree(body);
    }

    private int[] sizeOf(String url) throws Exception {
        byte[] file = mockMvc.perform(get(url))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "image/webp"))
                .andReturn()
                .getResponse()
                .getContentAsByteArray();
        BufferedImage image = ImageIO.read(new ByteArrayInputStream(file));
        return new int[] {image.getWidth(), image.getHeight()};
    }

    private static byte[] png(int width, int height) throws IOException {
        return encode(width, height, "png");
    }

    private static byte[] gif() throws IOException {
        return encode(10, 10, "gif");
    }

    private static byte[] encode(int width, int height, String format) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), format, bytes);
        return bytes.toByteArray();
    }
}
