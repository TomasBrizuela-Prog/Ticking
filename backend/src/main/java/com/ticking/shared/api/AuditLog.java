package com.ticking.shared.api;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Who did what and when, for the operations that move money, access or tickets. */
public interface AuditLog {

    /** Joins the caller's transaction, so what is rolled back is not recorded. */
    void record(Entry entry);

    /** Newest first. */
    Page search(Filter filter, int page, int size);

    enum Action {
        ORDER_REFUNDED,
        PERFORMANCE_CANCELLED,
        EVENT_CANCELLED,
        PERFORMANCE_RESCHEDULED,
        ROLES_CHANGED,
        SELLER_CONNECTED,
        SELLER_DISCONNECTED,
        SELLER_BROKEN,
        TICKET_TRANSFERRED,
        REFUND_REQUESTED,
        OVERPAYMENT_DETECTED,
        PAYMENT_PARTIALLY_REFUNDED,
        ORDER_STUCK
    }

    /** {@code actorId} is null when the system acted on its own. */
    record Entry(UUID actorId, Action action, String subjectType, UUID subjectId, String detail) {}

    /** Every field is optional. */
    record Filter(Action action, UUID actorId, String subjectId, Instant from, Instant until) {}

    record Line(
            UUID id, Instant occurredAt, UUID actorId, Action action, String subjectType, String subjectId,
            String detail) {}

    record Page(List<Line> items, int page, int size, long total) {}
}
