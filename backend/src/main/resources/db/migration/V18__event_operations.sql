-- Cancelling, rescheduling, purchase limits and ticket transfers.

-- Catalog module.
ALTER TABLE events
    ADD COLUMN cancelled_at   TIMESTAMPTZ,
    ADD COLUMN purchase_limit INTEGER NOT NULL DEFAULT 8,
    ADD CONSTRAINT ck_events_purchase_limit CHECK (purchase_limit BETWEEN 1 AND 20);

ALTER TABLE event_performances ADD COLUMN cancelled_at TIMESTAMPTZ;

-- Orders module. Until when the buyer may ask for the money back after a reschedule.
ALTER TABLE orders ADD COLUMN refund_until TIMESTAMPTZ;

-- Performances whose orders are refunded, including payments approved after the cancellation.
CREATE TABLE cancelled_performances (
    performance_id UUID        PRIMARY KEY,
    cancelled_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The queue of refunds: one row per order, so asking twice refunds once.
CREATE TABLE refund_tasks (
    order_id        UUID        PRIMARY KEY REFERENCES orders (id),
    reason          VARCHAR(10) NOT NULL,
    requested_by    UUID,
    attempts        INTEGER     NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    done_at         TIMESTAMPTZ
);

CREATE INDEX ix_refund_tasks_due ON refund_tasks (next_attempt_at) WHERE done_at IS NULL;

-- Ticketing module. A transfer voids the ticket and issues a new one for the same seat.
ALTER TABLE tickets
    ADD COLUMN cancelled_at     TIMESTAMPTZ,
    ADD COLUMN transferred_from UUID;

CREATE TABLE ticket_transfers (
    id            UUID         PRIMARY KEY,
    ticket_id     UUID         NOT NULL REFERENCES tickets (id),
    order_id      UUID         NOT NULL,
    from_user_id  UUID         NOT NULL,
    to_email      VARCHAR(254) NOT NULL,
    to_user_id    UUID,
    new_ticket_id UUID         REFERENCES tickets (id),
    status        VARCHAR(10)  NOT NULL,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    completed_at  TIMESTAMPTZ,
    CONSTRAINT ck_ticket_transfers_status CHECK (status IN ('PENDING', 'COMPLETED', 'CANCELLED'))
);

-- A ticket can be on its way to one person only.
CREATE UNIQUE INDEX ux_ticket_transfers_pending ON ticket_transfers (ticket_id) WHERE status = 'PENDING';
CREATE INDEX ix_ticket_transfers_email ON ticket_transfers (to_email) WHERE status = 'PENDING';
CREATE INDEX ix_ticket_transfers_order ON ticket_transfers (order_id);

-- Notifications module.
ALTER TABLE email_outbox
    ADD COLUMN previous_starts_at TIMESTAMPTZ,
    ADD COLUMN refund_until       TIMESTAMPTZ,
    DROP CONSTRAINT ck_email_outbox_kind,
    ADD CONSTRAINT ck_email_outbox_kind CHECK (
        (kind IN ('TICKETS', 'REFUND', 'LATE_REFUND', 'CANCELLATION', 'RESCHEDULE', 'TRANSFER_SENT',
                  'TRANSFER_RECEIVED', 'TRANSFER_INVITE',
                  'HOLDER_CANCEL', 'HOLDER_RESCHEDULE') AND order_id IS NOT NULL)
        OR (kind IN ('VERIFY_EMAIL', 'RESET_PASSWORD', 'SELLER_BROKEN') AND account_id IS NOT NULL));
