-- Refund tasks can now be about one payment. A task without payment_id refunds the order's own
-- payment, as before (at most one per order). A task with payment_id refunds that payment alone,
-- for money that arrived and does not belong to the order (a second payment, or a wrong amount).
ALTER TABLE refund_tasks DROP CONSTRAINT refund_tasks_pkey;

ALTER TABLE refund_tasks
    ADD COLUMN id         UUID         NOT NULL DEFAULT gen_random_uuid(),
    ADD COLUMN payment_id VARCHAR(100),
    ADD COLUMN amount     BIGINT,
    ADD CONSTRAINT refund_tasks_pkey PRIMARY KEY (id),
    ADD CONSTRAINT ck_refund_tasks_payment CHECK (
        (payment_id IS NULL AND amount IS NULL) OR (payment_id IS NOT NULL AND amount > 0));

-- Asking twice still refunds once: one task per order for the order's own payment, and one per payment.
CREATE UNIQUE INDEX ux_refund_tasks_order ON refund_tasks (order_id) WHERE payment_id IS NULL;
CREATE UNIQUE INDEX ux_refund_tasks_payment ON refund_tasks (payment_id) WHERE payment_id IS NOT NULL;

-- A partial refund made at the provider: the order stays paid, with what went back recorded.
ALTER TABLE orders
    ADD COLUMN refunded_amount BIGINT NOT NULL DEFAULT 0,
    ADD CONSTRAINT ck_orders_refunded_amount CHECK (refunded_amount >= 0 AND refunded_amount <= total);

-- Orders and refund tasks that wait too long are flagged once (see StuckOrders), so someone looks at them.
ALTER TABLE orders
    ADD COLUMN refund_pending_at TIMESTAMPTZ,
    ADD COLUMN stuck_flagged_at  TIMESTAMPTZ;
UPDATE orders SET refund_pending_at = now() WHERE status = 'REFUND_PENDING';

ALTER TABLE refund_tasks ADD COLUMN stuck_flagged_at TIMESTAMPTZ;
