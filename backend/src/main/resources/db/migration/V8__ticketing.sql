-- Ticketing module: one ticket per sold seat.

CREATE TABLE tickets (
    id          UUID         PRIMARY KEY,
    order_id    UUID         NOT NULL,
    user_id     UUID         NOT NULL,
    event_id    UUID         NOT NULL,
    seat_id     VARCHAR(160) NOT NULL,
    sector_name VARCHAR(120) NOT NULL,
    row_label   VARCHAR(10),
    seat_number INTEGER,
    gate        VARCHAR(20)  NOT NULL,
    price       BIGINT       NOT NULL,
    buyer_email VARCHAR(254) NOT NULL,
    event_name  VARCHAR(160) NOT NULL,
    venue_label VARCHAR(240) NOT NULL,
    starts_at   TIMESTAMPTZ  NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    used_at     TIMESTAMPTZ,
    used_by     UUID,
    -- A seat of an event has a single ticket.
    CONSTRAINT ux_tickets_seat UNIQUE (event_id, seat_id)
);

CREATE INDEX ix_tickets_user ON tickets (user_id, starts_at);
CREATE INDEX ix_tickets_order ON tickets (order_id);
