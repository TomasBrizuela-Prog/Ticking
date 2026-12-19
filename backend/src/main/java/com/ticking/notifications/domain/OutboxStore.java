package com.ticking.notifications.domain;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
public class OutboxStore {

    private static final int MAX_ATTEMPTS = 5;

    private final JdbcClient jdbc;

    /** Does nothing if an e-mail with that key is already there. */
    public void add(String idempotencyKey, Email email) {
        jdbc.sql("""
                        insert into email_outbox (id, idempotency_key, kind, order_id, recipient, event_name,
                            venue_label, starts_at, total, account_id, previous_starts_at, refund_until)
                        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        on conflict (idempotency_key) do nothing
                        """)
                .params(email.id(), idempotencyKey, email.kind().name(), email.orderId(), email.recipient(),
                        email.eventName(), email.venueLabel(),
                        timestamp(email.startsAt()), email.total(),
                        email.accountId(), timestamp(email.previousStartsAt()), timestamp(email.refundUntil()))
                .update();
    }

    /** Whether the order had another resend, different from this one, in the last minute. */
    public boolean resentRecently(UUID orderId, String idempotencyKey) {
        return jdbc.sql("""
                        select exists (
                            select 1 from email_outbox
                            where order_id = ? and idempotency_key like 'resend:%' and idempotency_key <> ?
                              and created_at > now() - interval '1 minute')
                        """)
                .params(orderId, idempotencyKey)
                .query(Boolean.class)
                .single();
    }

    /** The next e-mail to send, locked so no other instance takes it too. */
    public Optional<Email> lockNextDue() {
        return jdbc.sql("""
                        select id, kind, order_id, recipient, event_name, venue_label, starts_at, total,
                               account_id, previous_starts_at, refund_until
                        from email_outbox
                        where status = 'PENDING' and next_attempt_at <= now()
                        order by next_attempt_at
                        limit 1
                        for update skip locked
                        """)
                .query((row, index) -> new Email(
                        row.getObject("id", UUID.class),
                        Email.Kind.valueOf(row.getString("kind")),
                        row.getObject("order_id", UUID.class),
                        row.getString("recipient"),
                        row.getString("event_name"),
                        row.getString("venue_label"),
                        instant(row.getTimestamp("starts_at")),
                        row.getLong("total"),
                        row.getObject("account_id", UUID.class),
                        instant(row.getTimestamp("previous_starts_at")),
                        instant(row.getTimestamp("refund_until"))))
                .optional();
    }

    private static Timestamp timestamp(Instant instant) {
        return instant == null ? null : Timestamp.from(instant);
    }

    private static Instant instant(Timestamp timestamp) {
        return timestamp == null ? null : timestamp.toInstant();
    }

    public void markSent(UUID id) {
        jdbc.sql("update email_outbox set status = 'SENT', attempts = attempts + 1, sent_at = now() where id = ?")
                .param(id)
                .update();
    }

    /** Waits a minute longer after each failure, and gives up after the fifth. */
    public void markAttemptFailed(UUID id) {
        jdbc.sql("""
                        update email_outbox
                        set attempts = attempts + 1,
                            next_attempt_at = now() + (attempts + 1) * interval '1 minute',
                            status = case when attempts + 1 >= ? then 'FAILED' else status end
                        where id = ?
                        """)
                .params(MAX_ATTEMPTS, id)
                .update();
    }
}
