package com.ticking.shared.infrastructure;

import java.time.Duration;
import java.util.Map;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** A limit left out, or zero, does not apply. */
@ConfigurationProperties("ticking.rate-limit")
record RateLimitProperties(boolean enabled, Map<String, Rule> rules) {

    record Rule(int perIp, int perAccount, Duration window) {}
}
