package com.ticking.payments.domain;

import com.ticking.payments.api.PaymentGateway;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** The notifications already processed: one per payment and status. */
@Repository
@RequiredArgsConstructor
public class NotificationStore {

    private final JdbcClient jdbc;

    /** False if it was already there. */
    public boolean add(String paymentId, PaymentGateway.Status status) {
        return jdbc.sql("""
                        insert into payment_notifications (payment_id, status) values (?, ?)
                        on conflict (payment_id, status) do nothing
                        """)
                        .params(paymentId, status.name())
                        .update()
                == 1;
    }
}
