package com.ticking.orders.domain;

import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** The queue of orders to refund, one row each, and the performances that were cancelled. */
@Repository
@RequiredArgsConstructor
public class RefundTasks {

    private final JdbcClient jdbc;

    /** Does nothing if the order is already queued. */
    public void add(UUID orderId, Order.RefundReason reason, UUID requestedBy) {
        jdbc.sql("""
                        insert into refund_tasks (order_id, reason, requested_by) values (?, ?, ?)
                        on conflict (order_id) do nothing
                        """)
                .params(orderId, reason.name(), requestedBy)
                .update();
    }

    public List<UUID> due() {
        return jdbc.sql("""
                        select order_id from refund_tasks
                        where done_at is null and next_attempt_at <= now() order by created_at, order_id
                        """)
                .query(UUID.class)
                .list();
    }

    /** Locks a task that is still to be done, unless someone else is doing it. */
    public java.util.Optional<Task> lock(UUID orderId) {
        return jdbc.sql("""
                        select order_id, reason, requested_by from refund_tasks
                        where order_id = ? and done_at is null for update skip locked
                        """)
                .param(orderId)
                .query((row, index) -> new Task(
                        row.getObject("order_id", UUID.class),
                        Order.RefundReason.valueOf(row.getString("reason")),
                        row.getObject("requested_by", UUID.class)))
                .optional();
    }

    public void done(UUID orderId) {
        jdbc.sql("update refund_tasks set done_at = now(), attempts = attempts + 1 where order_id = ?")
                .param(orderId)
                .update();
    }

    /** Waits longer after every attempt, up to an hour. */
    public void postpone(UUID orderId) {
        jdbc.sql("""
                        update refund_tasks
                        set attempts = attempts + 1,
                            next_attempt_at = now() + least(attempts + 1, 60) * interval '1 minute'
                        where order_id = ? and done_at is null
                        """)
                .param(orderId)
                .update();
    }

    public void markCancelled(UUID performanceId) {
        jdbc.sql("insert into cancelled_performances (performance_id) values (?) on conflict do nothing")
                .param(performanceId)
                .update();
    }

    public boolean isCancelled(UUID performanceId) {
        return jdbc.sql("select exists (select 1 from cancelled_performances where performance_id = ?)")
                .param(performanceId)
                .query(Boolean.class)
                .single();
    }

    public record Task(UUID orderId, Order.RefundReason reason, UUID requestedBy) {}
}
