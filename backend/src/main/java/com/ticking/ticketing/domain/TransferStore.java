package com.ticking.ticketing.domain;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** The history of transfers, and the ones waiting for their recipient to have an account. */
@Repository
@RequiredArgsConstructor
public class TransferStore {

    private static final String SELECT =
            "select id, ticket_id, order_id, from_user_id, to_email, status from ticket_transfers ";

    private final JdbcClient jdbc;

    public void add(UUID id, Ticket ticket, String toEmail) {
        jdbc.sql("""
                        insert into ticket_transfers (id, ticket_id, order_id, from_user_id, to_email, status)
                        values (?, ?, ?, ?, ?, 'PENDING')
                        """)
                .params(id, ticket.id(), ticket.orderId(), ticket.userId(), toEmail)
                .update();
    }

    public Optional<Transfer> pendingOf(UUID ticketId) {
        return jdbc.sql(SELECT + "where ticket_id = ? and status = 'PENDING'")
                .param(ticketId)
                .query(TransferStore::map)
                .optional();
    }

    public Optional<Transfer> completedOf(UUID ticketId) {
        return jdbc.sql(SELECT + "where ticket_id = ? and status = 'COMPLETED'")
                .param(ticketId)
                .query(TransferStore::map)
                .optional();
    }

    public List<Transfer> pendingFor(String email) {
        return jdbc.sql(SELECT + "where to_email = ? and status = 'PENDING' order by created_at")
                .param(email)
                .query(TransferStore::map)
                .list();
    }

    public List<String> pendingEmails() {
        return jdbc.sql("select distinct to_email from ticket_transfers where status = 'PENDING'")
                .query(String.class)
                .list();
    }

    /** Where each ticket of a user is on its way to. */
    public Map<UUID, String> pendingFrom(UUID userId) {
        return jdbc.sql(SELECT + "where from_user_id = ? and status = 'PENDING'")
                .param(userId)
                .query(TransferStore::map)
                .list()
                .stream()
                .collect(Collectors.toMap(Transfer::ticketId, Transfer::toEmail));
    }

    public boolean anyPendingOfOrder(UUID orderId) {
        return jdbc.sql("select exists (select 1 from ticket_transfers where order_id = ? and status = 'PENDING')")
                .param(orderId)
                .query(Boolean.class)
                .single();
    }

    public void complete(UUID id, UUID toUserId, UUID newTicketId) {
        jdbc.sql("""
                        update ticket_transfers
                        set status = 'COMPLETED', to_user_id = ?, new_ticket_id = ?, completed_at = now()
                        where id = ? and status = 'PENDING'
                        """)
                .params(toUserId, newTicketId, id)
                .update();
    }

    public void cancel(UUID id) {
        jdbc.sql("update ticket_transfers set status = 'CANCELLED' where id = ? and status = 'PENDING'")
                .param(id)
                .update();
    }

    public void cancelPerformance(UUID performanceId) {
        jdbc.sql("""
                        update ticket_transfers set status = 'CANCELLED'
                        where status = 'PENDING'
                          and ticket_id in (select id from tickets where performance_id = ?)
                        """)
                .param(performanceId)
                .update();
    }

    public record Transfer(UUID id, UUID ticketId, UUID orderId, UUID fromUserId, String toEmail, String status) {}

    private static Transfer map(ResultSet row, int index) throws SQLException {
        return new Transfer(
                row.getObject("id", UUID.class),
                row.getObject("ticket_id", UUID.class),
                row.getObject("order_id", UUID.class),
                row.getObject("from_user_id", UUID.class),
                row.getString("to_email"),
                row.getString("status"));
    }
}
