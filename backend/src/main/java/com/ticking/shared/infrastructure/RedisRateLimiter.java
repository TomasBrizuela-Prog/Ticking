package com.ticking.shared.infrastructure;

import com.ticking.shared.api.RateLimiter;
import com.ticking.shared.api.TooManyRequestsException;
import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.BucketConfiguration;
import io.github.bucket4j.ConsumptionProbe;
import io.github.bucket4j.distributed.ExpirationAfterWriteStrategy;
import io.github.bucket4j.distributed.proxy.ProxyManager;
import io.github.bucket4j.redis.lettuce.Bucket4jLettuce;
import io.lettuce.core.RedisClient;
import io.lettuce.core.api.StatefulRedisConnection;
import io.lettuce.core.codec.ByteArrayCodec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Locale;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.stereotype.Component;

/**
 * Token buckets in Redis, shared by every instance. Unlike the virtual queue it fails open: losing
 * Redis must not lock everybody out of signing in or buying.
 */
@Slf4j
@Component
@EnableConfigurationProperties(RateLimitProperties.class)
class RedisRateLimiter implements RateLimiter {

    private static final Duration TIMEOUT = Duration.ofSeconds(1);

    private final RateLimitProperties properties;
    private final RedisConnectionFactory connections;
    private volatile ProxyManager<byte[]> buckets;

    RedisRateLimiter(RateLimitProperties properties, RedisConnectionFactory connections) {
        this.properties = properties;
        this.connections = connections;
    }

    @Override
    public void checkAccount(String rule, String account) {
        RateLimitProperties.Rule limits = rule(rule);
        if (limits != null && account != null) {
            consume(rule, "account", account.strip().toLowerCase(Locale.ROOT), limits.perAccount(), limits.window());
        }
    }

    void checkAddress(String rule, String address) {
        RateLimitProperties.Rule limits = rule(rule);
        if (limits != null) {
            consume(rule, "ip", address, limits.perIp(), limits.window());
        }
    }

    private RateLimitProperties.Rule rule(String name) {
        return properties.enabled() ? properties.rules().get(name) : null;
    }

    private void consume(String rule, String kind, String who, int limit, Duration window) {
        if (limit <= 0) {
            return;
        }
        ConsumptionProbe probe;
        try {
            BucketConfiguration configuration = BucketConfiguration.builder()
                    .addLimit(Bandwidth.builder().capacity(limit).refillGreedy(limit, window).build())
                    .build();
            // Hashed, so no address or e-mail is readable in Redis.
            byte[] key = ("rate:" + rule + ":" + kind + ":" + hash(who)).getBytes(StandardCharsets.UTF_8);
            probe = buckets().builder().build(key, () -> configuration).tryConsumeAndReturnRemaining(1);
        } catch (RuntimeException failure) {
            log.warn("Rate limit {} not applied: {}", rule, failure.getMessage());
            return;
        }
        if (!probe.isConsumed()) {
            throw new TooManyRequestsException(Duration.ofNanos(probe.getNanosToWaitForRefill()));
        }
    }

    /** Connected on first use, so the application starts without Redis. */
    private ProxyManager<byte[]> buckets() {
        ProxyManager<byte[]> current = buckets;
        if (current != null) {
            return current;
        }
        synchronized (this) {
            if (buckets == null) {
                RedisClient client = (RedisClient) ((LettuceConnectionFactory) connections).getRequiredNativeClient();
                StatefulRedisConnection<byte[], byte[]> connection = client.connect(ByteArrayCodec.INSTANCE);
                connection.setTimeout(TIMEOUT);
                buckets = Bucket4jLettuce.casBasedBuilder(connection)
                        .expirationAfterWrite(ExpirationAfterWriteStrategy.basedOnTimeForRefillingBucketUpToMax(
                                Duration.ofMinutes(1)))
                        .build();
            }
            return buckets;
        }
    }

    private static String hash(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest, 0, 16);
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException(exception);
        }
    }
}
