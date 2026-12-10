package com.ticking;

import java.time.ZoneOffset;
import java.util.TimeZone;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;

// The default in-memory user is excluded: authentication is not implemented yet.
@SpringBootApplication(exclude = UserDetailsServiceAutoConfiguration.class)
public class TickingApplication {

    public static void main(String[] args) {
        // The JVM time zone is sent to PostgreSQL on connect. Running in UTC keeps timestamps
        // consistent and avoids legacy zone names (e.g. America/Buenos_Aires) that it rejects.
        TimeZone.setDefault(TimeZone.getTimeZone(ZoneOffset.UTC));
        SpringApplication.run(TickingApplication.class, args);
    }
}
