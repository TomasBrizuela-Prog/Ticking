package com.ticking.shared.infrastructure;

import com.ticking.shared.api.AuditLog;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
class JdbcAuditLog implements AuditLog {

    private static final int MAX_DETAIL = 500;

    private final JdbcClient jdbc;

    @Override
    public void record(Entry entry) {
        String detail = entry.detail();
        jdbc.sql("""
                        insert into audit_log (id, actor_id, action, subject_type, subject_id, detail)
                        values (?, ?, ?, ?, ?, ?)
                        """)
                .params(
                        UUID.randomUUID(),
                        entry.actorId(),
                        entry.action().name(),
                        entry.subjectType(),
                        entry.subjectId().toString(),
                        detail == null || detail.length() <= MAX_DETAIL ? detail : detail.substring(0, MAX_DETAIL))
                .update();
    }

    @Override
    public Page search(Filter filter, int page, int size) {
        List<String> conditions = new ArrayList<>();
        Map<String, Object> params = new LinkedHashMap<>();
        if (filter.action() != null) {
            conditions.add("action = :action");
            params.put("action", filter.action().name());
        }
        if (filter.actorId() != null) {
            conditions.add("actor_id = :actor");
            params.put("actor", filter.actorId());
        }
        if (filter.subjectId() != null && !filter.subjectId().isBlank()) {
            conditions.add("subject_id = :subject");
            params.put("subject", filter.subjectId().strip());
        }
        if (filter.from() != null) {
            conditions.add("occurred_at >= :from");
            params.put("from", Timestamp.from(filter.from()));
        }
        if (filter.until() != null) {
            conditions.add("occurred_at < :until");
            params.put("until", Timestamp.from(filter.until()));
        }
        String where = conditions.isEmpty() ? "" : " where " + String.join(" and ", conditions);
        long total = jdbc.sql("select count(*) from audit_log" + where)
                .params(params)
                .query(Long.class)
                .single();
        String select = "select id, occurred_at, actor_id, action, subject_type, subject_id, detail from audit_log";
        List<Line> items = jdbc.sql(select + where + " order by occurred_at desc, id limit :size offset :offset")
                .params(params)
                .param("size", size)
                .param("offset", (long) page * size)
                .query((row, index) -> new Line(
                        row.getObject("id", UUID.class),
                        row.getTimestamp("occurred_at").toInstant(),
                        row.getObject("actor_id", UUID.class),
                        Action.valueOf(row.getString("action")),
                        row.getString("subject_type"),
                        row.getString("subject_id"),
                        row.getString("detail")))
                .list();
        return new Page(items, page, size, total);
    }
}
