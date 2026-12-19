package com.ticking.queue.domain;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
public class QueueSettingsStore {

    private static final String SELECT = """
            select performance_id, event_id, enabled, opens_at, admission_batch, admission_interval_seconds,
                   max_active, admission_ttl_seconds
            from queue_settings
            """;

    private final JdbcClient jdbc;

    public Optional<QueueSettings> find(UUID performanceId) {
        return jdbc.sql(SELECT + "where performance_id = ?")
                .param(performanceId)
                .query(QueueSettingsStore::map)
                .optional();
    }

    public List<QueueSettings> findEnabled() {
        return jdbc.sql(SELECT + "where enabled").query(QueueSettingsStore::map).list();
    }

    public void save(QueueSettings settings) {
        jdbc.sql("""
                        insert into queue_settings (performance_id, event_id, enabled, opens_at, admission_batch,
                            admission_interval_seconds, max_active, admission_ttl_seconds)
                        values (?, ?, ?, ?, ?, ?, ?, ?)
                        on conflict (performance_id) do update set
                            enabled = excluded.enabled,
                            opens_at = excluded.opens_at,
                            admission_batch = excluded.admission_batch,
                            admission_interval_seconds = excluded.admission_interval_seconds,
                            max_active = excluded.max_active,
                            admission_ttl_seconds = excluded.admission_ttl_seconds,
                            updated_at = now()
                        """)
                .params(
                        settings.performanceId(),
                        settings.eventId(),
                        settings.enabled(),
                        settings.opensAt() == null ? null : Timestamp.from(settings.opensAt()),
                        settings.admissionBatch(),
                        settings.admissionIntervalSeconds(),
                        settings.maxActive(),
                        settings.admissionTtlSeconds())
                .update();
    }

    private static QueueSettings map(ResultSet row, int index) throws SQLException {
        Timestamp opensAt = row.getTimestamp("opens_at");
        return new QueueSettings(
                row.getObject("performance_id", UUID.class),
                row.getObject("event_id", UUID.class),
                row.getBoolean("enabled"),
                opensAt == null ? null : opensAt.toInstant(),
                row.getInt("admission_batch"),
                row.getInt("admission_interval_seconds"),
                row.getInt("max_active"),
                row.getInt("admission_ttl_seconds"));
    }
}
