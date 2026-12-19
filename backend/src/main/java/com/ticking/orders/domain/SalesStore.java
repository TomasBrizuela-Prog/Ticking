package com.ticking.orders.domain;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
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
                        select performance_id, sum(total) as total, sum(service_fee) as fee,
                            sum(total - service_fee) as net
                        from orders where status = 'PAID' and event_id in (:events) group by performance_id
                        """)
                .param("events", eventIds)
                .query((row, index) -> money.put(
                        row.getObject("performance_id", UUID.class), new Money(row.getLong("total"), row.getLong("fee"), row.getLong("net"))))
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

    /** The orders that cancelling would refund; a null performance means the upcoming ones. */
    public Impact impact(UUID eventId, UUID performanceId) {
        return jdbc.sql("""
                        select count(*) filter (where o.status = 'PAID') as orders,
                               coalesce(sum((select count(*) from order_lines l where l.order_id = o.id))
                                   filter (where o.status = 'PAID'), 0) as tickets,
                               coalesce(sum(o.total) filter (where o.status = 'PAID'), 0) as amount,
                               count(*) filter (where o.status = 'PAYMENT_PENDING') as pending
                        from orders o
                        where o.event_id = :event and o.starts_at > now()
                          and (cast(:performance as uuid) is null or o.performance_id = cast(:performance as uuid))
                        """)
                .param("event", eventId)
                .param("performance", performanceId == null ? null : performanceId.toString())
                .query((row, index) -> new Impact(
                        row.getInt("orders"), row.getInt("tickets"), row.getLong("amount"), row.getInt("pending")))
                .single();
    }

    /** Paid and refunded orders, newest first. */
    public List<OrderRow> recentOrders(Collection<UUID> eventIds) {
        if (eventIds.isEmpty()) {
            return List.of();
        }
        return jdbc.sql("""
                        select o.id, o.event_name, o.starts_at, o.buyer_email, o.total, o.status, o.paid_at,
                               o.service_fee, o.payment_id,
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
                            paidAt.toInstant(),
                            "",
                            row.getLong("service_fee"),
                            row.getString("payment_id"));
                })
                .list();
    }

    /** Paid tickets per event since a moment. */
    public Map<UUID, Integer> soldSince(Instant since) {
        Map<UUID, Integer> sold = new HashMap<>();
        jdbc.sql("""
                        select o.event_id, count(*) as sold
                        from orders o join order_lines l on l.order_id = o.id
                        where o.status = 'PAID' and o.paid_at >= :since
                        group by o.event_id
                        """)
                .param("since", Timestamp.from(since))
                .query((row, index) -> sold.put(row.getObject("event_id", UUID.class), row.getInt("sold")))
                .list();
        return sold;
    }

    /** What each order bought, as the back office reads it. */
    public Map<UUID, String> placesOf(Collection<UUID> orderIds) {
        if (orderIds.isEmpty()) {
            return Map.of();
        }
        Map<UUID, List<Order.Line>> lines = new HashMap<>();
        jdbc.sql("""
                        select order_id, seat_id, sector_name, row_label, seat_number, gate, price
                        from order_lines where order_id in (:orders) order by sector_name, row_label, seat_number
                        """)
                .param("orders", orderIds)
                .query((row, index) -> lines
                        .computeIfAbsent(row.getObject("order_id", UUID.class), id -> new ArrayList<>())
                        .add(new Order.Line(
                                row.getString("seat_id"),
                                row.getString("sector_name"),
                                row.getString("row_label"),
                                row.getObject("seat_number", Integer.class),
                                row.getString("gate"),
                                row.getLong("price"))))
                .list();
        Map<UUID, String> places = new HashMap<>();
        lines.forEach((order, bought) -> places.put(order, Stream.concat(
                        Order.count(bought).stream()
                                .map(area -> area.name() + ", entrada general × " + area.quantity()),
                        bought.stream()
                                .filter(line -> !line.standing())
                                .map(line -> line.sectorName() + ", fila " + line.row() + ", asiento "
                                        + line.number()))
                .collect(Collectors.joining("; "))));
        return places;
    }

    public record Money(long total, long fee, long net) {}

    public record SectorSales(UUID performanceId, String sector, int sold) {}

    public record OrderRow(
            UUID id,
            String eventName,
            Instant startsAt,
            String buyerEmail,
            int tickets,
            long total,
            String status,
            Instant paidAt,
            String places,
            long serviceFee,
            String paymentId) {}

    /** Orders and money a cancellation would give back. The amount is in cents. */
    public record Impact(int orders, int tickets, long amount, int pendingPayments) {}
}
