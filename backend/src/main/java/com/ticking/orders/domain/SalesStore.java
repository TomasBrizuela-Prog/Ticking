package com.ticking.orders.domain;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Read-only figures about paid orders. Every query is limited to the given events. */
@Repository
@RequiredArgsConstructor
public class SalesStore {

    private static final int LISTED_ORDERS = 200;

    private final JdbcClient jdbc;

    /** Money collected per performance: with the service fee, and without it. */
    public Map<UUID, Money> moneyByPerformance(Collection<UUID> eventIds) {
        Map<UUID, Money> money = new HashMap<>();
        if (eventIds.isEmpty()) {
            return money;
        }
        jdbc.sql("""
                        select performance_id, sum(total) as total, sum(total - service_fee) as net
                        from orders where status = 'PAID' and event_id in (:events) group by performance_id
                        """)
                .param("events", eventIds)
                .query((row, index) -> money.put(
                        row.getObject("performance_id", UUID.class), new Money(row.getLong("total"), row.getLong("net"))))
                .list();
        return money;
    }

    /** Tickets sold per performance and sector. */
    public List<SectorSales> soldBySector(Collection<UUID> eventIds) {
        if (eventIds.isEmpty()) {
            return List.of();
        }
        return jdbc.sql("""
                        select o.performance_id, l.sector_name, count(*) as sold
                        from orders o join order_lines l on l.order_id = o.id
                        where o.status = 'PAID' and o.event_id in (:events)
                        group by o.performance_id, l.sector_name
                        """)
                .param("events", eventIds)
                .query((row, index) -> new SectorSales(
                        row.getObject("performance_id", UUID.class), row.getString("sector_name"), row.getInt("sold")))
                .list();
    }

    /** Tickets sold each day in Argentina, for the days that had sales. */
    public Map<LocalDate, Integer> soldByDay(Collection<UUID> eventIds, LocalDate since) {
        Map<LocalDate, Integer> days = new HashMap<>();
        if (eventIds.isEmpty()) {
            return days;
        }
        jdbc.sql("""
                        select (o.paid_at at time zone 'America/Argentina/Cordoba')::date as day, count(*) as sold
                        from orders o join order_lines l on l.order_id = o.id
                        where o.status = 'PAID' and o.event_id in (:events)
                          and (o.paid_at at time zone 'America/Argentina/Cordoba')::date >= cast(:since as date)
                        group by day
                        """)
                .param("events", eventIds)
                .param("since", since.toString())
                .query((row, index) -> days.put(row.getObject("day", LocalDate.class), row.getInt("sold")))
                .list();
        return days;
    }

    /** Paid and refunded orders, newest first. */
    public List<OrderRow> recentOrders(Collection<UUID> eventIds) {
        if (eventIds.isEmpty()) {
            return List.of();
        }
        return jdbc.sql("""
                        select o.id, o.event_name, o.starts_at, o.buyer_email, o.total, o.status, o.paid_at,
                               (select count(*) from order_lines l where l.order_id = o.id) as tickets
                        from orders o
                        where o.status in ('PAID', 'REFUND_PENDING', 'REFUNDED') and o.event_id in (:events)
                        order by o.paid_at desc
                        limit :limit
                        """)
                .param("events", eventIds)
                .param("limit", LISTED_ORDERS)
                .query((row, index) -> {
                    Timestamp paidAt = row.getTimestamp("paid_at");
                    return new OrderRow(
                            row.getObject("id", UUID.class),
                            row.getString("event_name"),
                            row.getTimestamp("starts_at").toInstant(),
                            row.getString("buyer_email"),
                            row.getInt("tickets"),
                            row.getLong("total"),
                            row.getString("status"),
                            paidAt.toInstant());
                })
                .list();
    }

    public record Money(long total, long net) {}

    public record SectorSales(UUID performanceId, String sector, int sold) {}

    public record OrderRow(
            UUID id,
            String eventName,
            Instant startsAt,
            String buyerEmail,
            int tickets,
            long total,
            String status,
            Instant paidAt) {}
}
