package com.ticking.queue.domain;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.connection.RedisZSetCommands.ZAddArgs;
import org.springframework.data.redis.core.RedisCallback;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.stereotype.Component;

/**
 * The line of each performance in Redis: a sorted set of who waits, another of who is buying (by
 * the time their admission ends), one key with a lifetime per admission and the last time each
 * waiting user was seen. Every change that must not race is a Lua script.
 */
@Component
public class QueueLine {

    private static final RedisScript<Long> JOIN = script("redis/queue-join.lua");
    private static final RedisScript<Long> ADMIT = script("redis/queue-admit.lua");
    private static final RedisScript<Long> LEAVE = script("redis/queue-leave.lua");

    private final StringRedisTemplate redis;
    private final Duration grace;
    private final SecureRandom random = new SecureRandom();

    public QueueLine(StringRedisTemplate redis, @Value("${ticking.queue.grace-period}") Duration grace) {
        this.redis = redis;
        this.grace = grace;
    }

    public Duration grace() {
        return grace;
    }

    /** Joining again keeps the place. An admitted user is left as they are. */
    public void join(QueueSettings settings, UUID userId) {
        UUID performance = settings.performanceId();
        call(() -> redis.execute(
                JOIN,
                List.of(line(performance), presence(performance), key(performance, "sequence"),
                        admission(performance, userId)),
                userId.toString(),
                Long.toString(opening(settings)),
                Double.toString(random.nextDouble()),
                Long.toString(grace.toMillis())));
    }

    /** Lets the next ones in, if it is time and there is room. Returns how many. */
    public long admit(QueueSettings settings) {
        UUID performance = settings.performanceId();
        return call(() -> redis.execute(
                ADMIT,
                List.of(line(performance), presence(performance), active(performance),
                        key(performance, "last-admission"), key(performance, "admitted"),
                        key(performance, "abandoned")),
                Long.toString(opening(settings)),
                Integer.toString(settings.admissionBatch()),
                Long.toString(Duration.ofSeconds(settings.admissionIntervalSeconds()).toMillis()),
                Integer.toString(settings.maxActive()),
                Long.toString(Duration.ofSeconds(settings.admissionTtlSeconds()).toMillis()),
                Long.toString(grace.toMillis()),
                key(performance, "admission:")));
    }

    public void leave(UUID performanceId, UUID userId, boolean abandoned) {
        call(() -> redis.execute(
                LEAVE,
                List.of(line(performanceId), presence(performanceId), active(performanceId),
                        admission(performanceId, userId), key(performanceId, "abandoned")),
                userId.toString(),
                abandoned ? "1" : "0"));
    }

    /** When the admission of the user ends, or null if they have none. */
    public Instant admissionEnd(UUID performanceId, UUID userId) {
        String value = call(() -> redis.opsForValue().get(admission(performanceId, userId)));
        return value == null ? null : Instant.ofEpochMilli(Long.parseLong(value));
    }

    /** Place in the line counted from 1, or null if the user is not waiting. */
    public Long position(UUID performanceId, UUID userId) {
        Long rank = call(() -> redis.opsForZSet().rank(line(performanceId), userId.toString()));
        return rank == null ? null : rank + 1;
    }

    /** The places of everyone waiting, read once to tell many users at a time. */
    public Map<UUID, Long> positions(UUID performanceId) {
        Set<String> waiting = call(() -> redis.opsForZSet().range(line(performanceId), 0, -1));
        Map<UUID, Long> positions = new HashMap<>();
        long position = 0;
        for (String user : waiting) {
            positions.put(UUID.fromString(user), ++position);
        }
        return positions;
    }

    /** Notes that these users are still there. Only those waiting are remembered. */
    public void seen(UUID performanceId, Collection<UUID> userIds) {
        if (userIds.isEmpty()) {
            return;
        }
        double now = System.currentTimeMillis();
        byte[] key = bytes(presence(performanceId));
        List<byte[]> users = userIds.stream().map(user -> bytes(user.toString())).toList();
        call(() -> redis.executePipelined((RedisCallback<Object>) connection -> {
            users.forEach(user -> connection.zSetCommands().zAdd(key, now, user, ZAddArgs.ifExists()));
            return null;
        }));
    }

    public Figures figures(UUID performanceId) {
        double now = System.currentTimeMillis();
        return call(() -> {
            Long waiting = redis.opsForZSet().zCard(line(performanceId));
            Long buying = redis.opsForZSet().count(active(performanceId), now, Double.MAX_VALUE);
            Long admitted = redis.opsForZSet().count(key(performanceId, "admitted"), now - 60_000, Double.MAX_VALUE);
            String abandoned = redis.opsForValue().get(key(performanceId, "abandoned"));
            return new Figures(waiting, admitted, buying, abandoned == null ? 0 : Long.parseLong(abandoned));
        });
    }

    private static long opening(QueueSettings settings) {
        return settings.opensAt() == null ? 0 : settings.opensAt().toEpochMilli();
    }

    private static String key(UUID performanceId, String suffix) {
        // The braces keep the keys of a performance together if Redis is ever a cluster.
        return "queue:{" + performanceId + "}:" + suffix;
    }

    private static String line(UUID performanceId) {
        return key(performanceId, "line");
    }

    private static String presence(UUID performanceId) {
        return key(performanceId, "presence");
    }

    private static String active(UUID performanceId) {
        return key(performanceId, "active");
    }

    private static String admission(UUID performanceId, UUID userId) {
        return key(performanceId, "admission:" + userId);
    }

    private static byte[] bytes(String value) {
        return value.getBytes(StandardCharsets.UTF_8);
    }

    private static <T> T call(Supplier<T> command) {
        try {
            return command.get();
        } catch (DataAccessException exception) {
            throw new QueueUnavailableException(exception);
        }
    }

    private static RedisScript<Long> script(String path) {
        return new DefaultRedisScript<>(read(path), Long.class);
    }

    private static String read(String path) {
        try {
            return new ClassPathResource(path).getContentAsString(StandardCharsets.UTF_8);
        } catch (IOException exception) {
            throw new UncheckedIOException(exception);
        }
    }

    /** What admins watch. */
    public record Figures(long waiting, long admittedPerMinute, long activeBuyers, long abandoned) {}
}
