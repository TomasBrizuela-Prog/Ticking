package com.ticking.orders.domain;

import com.ticking.payments.api.OpenSales;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Payments in process and refunds still to be made, for the orders of one organization. */
@Component
@RequiredArgsConstructor
class OrganizationOpenSales implements OpenSales {

    private final JdbcClient jdbc;

    @Override
    public boolean hasMoneyInMotion(UUID organizationId) {
        return jdbc.sql("""
                        select exists (
                            select 1 from orders
                            where organization_id = :organization and status in ('PAYMENT_PENDING', 'REFUND_PENDING')
                        ) or exists (
                            select 1 from refund_tasks t join orders o on o.id = t.order_id
                            where o.organization_id = :organization and t.done_at is null
                        )
                        """)
                .param("organization", organizationId)
                .query(Boolean.class)
                .single();
    }
}
