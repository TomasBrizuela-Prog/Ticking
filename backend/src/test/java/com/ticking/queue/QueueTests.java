package com.ticking.queue;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.ticking.PurchaseFlowTest;
import com.ticking.auth.domain.Role;
import com.ticking.auth.domain.User;
import com.ticking.queue.api.QueueGate;
import com.ticking.queue.domain.QueuePacer;
import com.ticking.queue.domain.QueueService;
import com.ticking.queue.domain.QueueSettings;
import com.ticking.queue.domain.QueueSettingsStore;
import com.ticking.queue.domain.QueueState;
import com.ticking.venues.api.SeatMap;
import com.ticking.venues.api.VenueDirectory;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.containers.GenericContainer;

class QueueTests extends PurchaseFlowTest {

    @Autowired
    private QueueSettingsStore settings;

    @Autowired
    private QueueService queue;

    @Autowired
    private QueuePacer pacer;

    @Autowired
    private StringRedisTemplate redis;

    @Autowired
    private GenericContainer<?> redisContainer;

    @Autowired
    private VenueDirectory venues;

    @Test
    void whoJoinsBeforeOpeningIsDrawnAtRandomAndRepeatingChangesNothing() {
        enable(Instant.now().plusSeconds(3600), 100, 500, 900);
        List<UUID> early = IntStream.range(0, 40).mapToObj(index -> createUser().getId()).toList();
        early.forEach(user -> assertThat(join(user).status()).isEqualTo(QueueState.Status.WAITING_ROOM));
        early.forEach(this::join);

        open();
        UUID late = createUser().getId();
        join(late);

        List<UUID> line = inOrderOfPosition(early);
        assertThat(line).containsExactlyInAnyOrderElementsOf(early);
        // The odds of a draw matching the order of arrival are one in 40 factorial.
        assertThat(line).isNotEqualTo(early);
        assertThat(view(late).position()).isEqualTo(41);
        assertThat(join(line.getFirst()).position()).isEqualTo(1);
    }

    @Test
    void afterOpeningItIsFirstComeFirstServed() {
        enable(null, 100, 500, 900);
        List<UUID> users = IntStream.range(0, 5).mapToObj(index -> createUser().getId()).toList();
        users.forEach(this::join);

        assertThat(inOrderOfPosition(users)).isEqualTo(users);
        QueueState third = view(users.get(2));
        assertThat(third.peopleAhead()).isEqualTo(2);
        assertThat(third.estimatedSeconds()).isEqualTo(1);
    }

    @Test
    void joiningNeedsAVerifiedEmail() throws Exception {
        enable(null, 1, 1, 900);
        User unverified = createUser();
        jdbc.sql("update users set email_verified_at = null where id = ?").param(unverified.getId()).update();

        mockMvc.perform(authorized(post(path(), eventId, performanceId), signIn(unverified)))
                .andExpect(status().isForbidden());
    }

    @Test
    void thePacerNeverLetsMoreThanTheLimitBuyAtOnce() throws Exception {
        enable(null, 5, 2, 900);
        List<UUID> users = IntStream.range(0, 6).mapToObj(index -> createUser().getId()).toList();
        users.forEach(this::join);

        pacer.tick();
        assertThat(admitted(users)).containsExactly(users.get(0), users.get(1));
        nextInterval();
        pacer.tick();
        assertThat(admitted(users)).hasSize(2);

        queue.leave(users.get(0), performanceId);
        nextInterval();
        pacer.tick();
        assertThat(admitted(users)).containsExactly(users.get(1), users.get(2));
    }

    @Test
    void holdingAndPayingNeedAnAdmissionAndBuyingGivesTheSlotBack() throws Exception {
        enable(null, 1, 1, 900);
        Session buyer = buyer();
        Session other = buyer();
        mockMvc.perform(authorized(json(post("/api/holds"), holdOf(UUID.randomUUID().toString(), seat(1))), buyer))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("QUEUE_REQUIRED"));

        String token = admit(buyer);
        join(userOf(other));
        // Someone else's turn is worth nothing.
        holdWith(other, token, seat(1)).andExpect(status().isForbidden());
        holdWith(buyer, token + "x", seat(1)).andExpect(status().isForbidden());
        JsonNode held = body(holdWith(buyer, token, seat(1)).andExpect(status().isOk()).andReturn());

        Map<String, Object> order = Map.of("holdId", held.get("id").asText());
        mockMvc.perform(authorized(json(post("/api/orders"), order), buyer)).andExpect(status().isForbidden());
        JsonNode created = body(mockMvc.perform(
                        authorized(json(post("/api/orders"), order), buyer).header(QueueGate.HEADER, token))
                .andExpect(status().isOk())
                .andReturn());

        Map<String, Object> payment = Map.of("buyerEmail", "buyer@example.com", "simulatedOutcome", "approved");
        String pay = "/api/orders/" + created.get("id").asText() + "/payment";
        mockMvc.perform(authorized(json(post(pay), payment), buyer)).andExpect(status().isForbidden());
        mockMvc.perform(authorized(json(post(pay), payment), buyer).header(QueueGate.HEADER, token))
                .andExpect(jsonPath("$.status").value("paid"));

        // The turn ended with the purchase: the next one goes in, and the old token is spent.
        holdWith(buyer, token, seat(2)).andExpect(status().isForbidden());
        nextInterval();
        pacer.tick();
        assertThat(view(userOf(other)).status()).isEqualTo(QueueState.Status.ADMITTED);
    }

    @Test
    void anExpiredAdmissionIsRefusedAndItsSlotIsFreed() throws Exception {
        enable(null, 1, 1, 1);
        Session first = buyer();
        String token = admit(first);
        UUID next = createUser().getId();
        join(next);

        Thread.sleep(1200);
        holdWith(first, token, seat(1)).andExpect(status().isForbidden());
        pacer.tick();

        assertThat(view(next).status()).isEqualTo(QueueState.Status.ADMITTED);
        assertThat(view(userOf(first)).status()).isEqualTo(QueueState.Status.NOT_JOINED);
    }

    @Test
    void whoStaysAwayLongerThanTheGracePeriodLosesTheirPlace() {
        enable(Instant.now().plusSeconds(3600), 1, 1, 900);
        UUID gone = createUser().getId();
        join(gone);
        redis.opsForZSet().add(
                "queue:{" + performanceId + "}:presence",
                gone.toString(),
                System.currentTimeMillis() - Duration.ofMinutes(6).toMillis());

        pacer.tick();

        assertThat(view(gone).status()).isEqualTo(QueueState.Status.NOT_JOINED);
        assertThat(redis.opsForValue().get("queue:{" + performanceId + "}:abandoned")).isEqualTo("1");
    }

    @Test
    void everyoneWaitingHearsAtOnceThatItSoldOut() throws Exception {
        sellEverything();
        enable(Instant.now().plusSeconds(3600), 1, 1, 900);
        Session late = buyer();
        redis.opsForZSet().add("queue:{" + performanceId + "}:line", userOf(late).toString(), 0.5);

        MvcResult stream = mockMvc.perform(authorized(
                        get(path() + "/stream", eventId, performanceId), late))
                .andExpect(request().asyncStarted())
                .andReturn();
        pacer.tick();

        assertThat(stream.getResponse().getContentAsString()).contains("SOLD_OUT");
        mockMvc.perform(authorized(post(path(), eventId, performanceId), buyer()))
                .andExpect(jsonPath("$.status").value("SOLD_OUT"));
    }

    @Test
    void theStreamReportsThePlaceAndThenTheTurn() throws Exception {
        enable(null, 1, 1, 900);
        Session buyer = buyer();
        join(userOf(buyer));

        MvcResult stream = mockMvc.perform(authorized(get(path() + "/stream", eventId, performanceId), buyer))
                .andExpect(request().asyncStarted())
                .andReturn();
        assertThat(stream.getResponse().getContentAsString()).contains("\"WAITING\"", "\"position\":1");
        pacer.tick();

        assertThat(stream.getResponse().getContentAsString()).contains("\"ADMITTED\"", "\"token\"");
    }

    @Test
    void withoutRedisQueuedPerformancesCloseAndTheRestStillSell() throws Exception {
        enable(null, 1, 1, 900);
        Session buyer = buyer();
        String token = admit(buyer);
        Session other = buyer();
        redisContainer.getDockerClient().pauseContainerCmd(redisContainer.getContainerId()).exec();
        try {
            holdWith(buyer, token, seat(1))
                    .andExpect(status().isServiceUnavailable())
                    .andExpect(jsonPath("$.code").value("QUEUE_UNAVAILABLE"));
            mockMvc.perform(authorized(
                            json(post("/api/holds"), holdOf(laterPerformanceId, "later", seat(1))), other))
                    .andExpect(status().isOk());
        } finally {
            redisContainer.getDockerClient().unpauseContainerCmd(redisContainer.getContainerId()).exec();
        }
    }

    @Test
    void producersManageOnlyTheQueuesOfTheirEvents() throws Exception {
        Session producer = signIn(createUser(Role.PRODUCER));
        Map<String, Object> change = Map.of(
                "enabled", true,
                "admissionBatch", 10,
                "admissionIntervalSeconds", 5,
                "maxActive", 50,
                "admissionTtlSeconds", 900);
        String path = "/api/queue-settings/{eventId}/{performanceId}";

        mockMvc.perform(authorized(json(put(path, eventId, performanceId), change), producer))
                .andExpect(status().isForbidden());
        assertThat(read(authorized(get("/api/queue-settings"), producer))).isEmpty();

        mockMvc.perform(authorized(json(put(path, eventId, performanceId), change), signIn(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.settings.enabled").value(true))
                .andExpect(jsonPath("$.figures.waiting").value(0));
        assertThat(read(get("/api/queues")).findValuesAsText("performanceId")).contains(performanceId.toString());
        mockMvc.perform(authorized(delete(path(), eventId, performanceId), buyer()))
                .andExpect(status().isNoContent());
    }

    private static String path() {
        return "/api/queue/{eventId}/{performanceId}";
    }

    private void enable(Instant opensAt, int batch, int maxActive, int ttlSeconds) {
        settings.save(new QueueSettings(performanceId, eventId, true, opensAt, batch, 1, maxActive, ttlSeconds));
    }

    private void open() {
        jdbc.sql("update queue_settings set opens_at = null where performance_id = ?")
                .param(performanceId)
                .update();
    }

    private static void nextInterval() throws InterruptedException {
        Thread.sleep(1100);
    }

    private QueueState join(UUID user) {
        return queue.join(user, eventId, performanceId);
    }

    private QueueState view(UUID user) {
        return queue.view(user, eventId, performanceId);
    }

    private List<UUID> inOrderOfPosition(List<UUID> users) {
        List<UUID> ordered = new ArrayList<>(users);
        ordered.sort(java.util.Comparator.comparing(user -> view(user).position()));
        return ordered;
    }

    private List<UUID> admitted(List<UUID> users) {
        return users.stream()
                .filter(user -> view(user).status() == QueueState.Status.ADMITTED)
                .toList();
    }

    private UUID userOf(Session session) throws Exception {
        return UUID.fromString(read(authorized(get("/api/me"), session)).get("id").asText());
    }

    /** Joins and waits for the pacer: the queue must have room. */
    private String admit(Session buyer) throws Exception {
        join(userOf(buyer));
        pacer.tick();
        return view(userOf(buyer)).token();
    }

    private org.springframework.test.web.servlet.ResultActions holdWith(Session buyer, String token, String seat)
            throws Exception {
        return mockMvc.perform(authorized(json(post("/api/holds"), holdOf(UUID.randomUUID().toString(), seat)), buyer)
                .header(QueueGate.HEADER, token));
    }

    private JsonNode body(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    /** The whole small venue, its seats and its standing places, eight per buyer. */
    private void sellEverything() throws Exception {
        List<String> places = new ArrayList<>(
                venues.seatMap(venueId).orElseThrow().seats().stream().map(SeatMap.Seat::id).toList());
        places.addAll(List.of(standing(1), standing(2), standing(3)));
        for (int from = 0; from < places.size(); from += 8) {
            Session buyer = buyer();
            List<String> batch = places.subList(from, Math.min(from + 8, places.size()));
            pay(buyer, order(buyer, hold(buyer, batch.toArray(String[]::new))), false);
        }
    }
}
