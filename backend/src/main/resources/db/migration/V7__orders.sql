-- Orders module: one purchase per hold.

CREATE TABLE orders (
    id          UUID         PRIMARY KEY,
    user_id     UUID         NOT NULL,
    event_id    UUID         NOT NULL,
    -- The idempotency key of an order: a hold can only be bought once.
    hold_id     UUID         NOT NULL,
    status      VARCHAR(10)  NOT NULL DEFAULT 'PENDING',
    total       BIGINT       NOT NULL,
    -- Part of the total, never added on top of it.
    service_fee BIGINT       NOT NULL,
    buyer_email VARCHAR(254),
    -- Copied from the event, so a purchase reads the same if the event changes later.
    event_name  VARCHAR(160) NOT NULL,
    venue_label VARCHAR(240) NOT NULL,
    starts_at   TIMESTAMPTZ  NOT NULL,
    expires_at  TIMESTAMPTZ  NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    paid_at     TIMESTAMPTZ,
    CONSTRAINT ux_orders_hold UNIQUE (hold_id),
    CONSTRAINT ck_orders_status CHECK (status IN ('PENDING', 'PAID', 'REJECTED'))
);

CREATE INDEX ix_orders_user ON orders (user_id, created_at);
CREATE INDEX ix_orders_event ON orders (event_id) WHERE status = 'PAID';

CREATE TABLE order_lines (
    order_id    UUID         NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    seat_id     VARCHAR(160) NOT NULL,
    sector_name VARCHAR(120) NOT NULL,
    row_label   VARCHAR(10),
    seat_number INTEGER,
    gate        VARCHAR(20)  NOT NULL,
    price       BIGINT       NOT NULL,
    PRIMARY KEY (order_id, seat_id)
);
