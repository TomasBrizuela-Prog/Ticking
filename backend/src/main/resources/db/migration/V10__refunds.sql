-- A refund gives the seat back: the order is kept as refunded and its tickets are voided.

ALTER TABLE orders
    ADD COLUMN refunded_at TIMESTAMPTZ,
    DROP CONSTRAINT ck_orders_status,
    ADD CONSTRAINT ck_orders_status CHECK (status IN ('PENDING', 'PAID', 'REJECTED', 'REFUNDED'));

ALTER TABLE tickets
    ADD COLUMN voided_at TIMESTAMPTZ,
    DROP CONSTRAINT ux_tickets_seat;

-- A seat of an event has a single valid ticket; voided ones do not count.
CREATE UNIQUE INDEX ux_tickets_seat ON tickets (event_id, seat_id) WHERE voided_at IS NULL;
