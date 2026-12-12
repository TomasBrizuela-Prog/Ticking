-- Real payments: an order waits for its payment, remembers where it was paid and may owe money back.

ALTER TABLE orders
    ALTER COLUMN status TYPE VARCHAR(20),
    DROP CONSTRAINT ck_orders_status,
    ADD CONSTRAINT ck_orders_status CHECK (status IN
        ('PENDING', 'PAYMENT_PENDING', 'PAID', 'REJECTED', 'REFUND_PENDING', 'REFUNDED')),
    ADD COLUMN payment_provider   VARCHAR(20),
    ADD COLUMN payment_id         VARCHAR(64),
    -- The provider's reason for the current status.
    ADD COLUMN payment_detail     VARCHAR(80),
    ADD COLUMN payment_started_at TIMESTAMPTZ,
    -- Set once the provider says the payment is in process, not decided right away.
    ADD COLUMN awaiting_since     TIMESTAMPTZ,
    -- Why the money is being given back: asked by an admin, or paid too late.
    ADD COLUMN refund_reason      VARCHAR(10);

UPDATE orders SET payment_provider = 'simulated' WHERE status IN ('PAID', 'REFUNDED');

-- Each payment attempt is an order, so a rejected one can be followed by another for the same hold.
ALTER TABLE orders DROP CONSTRAINT ux_orders_hold;
CREATE UNIQUE INDEX ux_orders_hold ON orders (hold_id)
    WHERE status IN ('PENDING', 'PAYMENT_PENDING', 'PAID');
CREATE INDEX ix_orders_hold ON orders (hold_id);
CREATE UNIQUE INDEX ux_orders_payment ON orders (payment_provider, payment_id) WHERE payment_id IS NOT NULL;
CREATE INDEX ix_orders_unsettled ON orders (status) WHERE status IN ('PAYMENT_PENDING', 'REFUND_PENDING');

-- A hold being paid cannot be changed or released by the buyer.
ALTER TABLE holds ADD COLUMN in_payment BOOLEAN NOT NULL DEFAULT false;

-- Payments module: one row per notification processed.
CREATE TABLE payment_notifications (
    payment_id  VARCHAR(64) NOT NULL,
    status      VARCHAR(20) NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (payment_id, status)
);

ALTER TABLE email_outbox
    ALTER COLUMN kind TYPE VARCHAR(20),
    DROP CONSTRAINT ck_email_outbox_kind,
    ADD CONSTRAINT ck_email_outbox_kind CHECK (kind IN ('TICKETS', 'REFUND', 'LATE_REFUND'));
