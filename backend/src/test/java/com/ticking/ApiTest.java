package com.ticking;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.ticking.auth.domain.Role;
import com.ticking.auth.domain.User;
import com.ticking.auth.domain.UserRepository;
import jakarta.servlet.http.Cookie;
import java.util.EnumSet;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** Base class of the API tests: the whole application against real PostgreSQL and Redis. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
public abstract class ApiTest {

    protected static final String PASSWORD = "correct-horse-battery";

    @Autowired
    protected MockMvc mockMvc;

    @Autowired
    protected ObjectMapper objectMapper;

    @Autowired
    protected UserRepository users;

    @Autowired
    private PasswordEncoder passwordEncoder;

    /** Creates a user with a unique email, so tests do not interfere with each other. */
    protected User createUser(Role... roles) {
        EnumSet<Role> set = EnumSet.of(Role.CUSTOMER, roles);
        String email = "user-" + UUID.randomUUID() + "@example.com";
        User user = User.withPassword(email, "Test User", passwordEncoder.encode(PASSWORD), set);
        user.markEmailVerified();
        return users.saveAndFlush(user);
    }

    protected Session signIn(User user) throws Exception {
        MvcResult result = mockMvc.perform(json(post("/api/auth/login"),
                        Map.of("email", user.getEmail(), "password", PASSWORD)))
                .andExpect(status().isOk())
                .andReturn();
        return session(result);
    }

    protected Session session(MvcResult result) throws Exception {
        String token = objectMapper
                .readTree(result.getResponse().getContentAsString())
                .get("accessToken")
                .asText();
        return new Session(token, result.getResponse().getCookie("ticking_refresh"));
    }

    protected MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder request, Object body)
            throws Exception {
        return request.contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body));
    }

    protected static MockHttpServletRequestBuilder authorized(
            MockHttpServletRequestBuilder request, Session session) {
        return request.header(HttpHeaders.AUTHORIZATION, "Bearer " + session.accessToken());
    }

    public record Session(String accessToken, Cookie refreshCookie) {}
}
