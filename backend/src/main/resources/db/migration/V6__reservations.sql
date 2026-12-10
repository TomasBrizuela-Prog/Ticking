-- Reservations module: who owns each seat. This is the source of truth against double booking.

CREATE TABLE holds (
    id              UUID        PRIMARY KEY,
    -- Users and events belong to other modules: referenced by id, without a foreign key.
    user_id         UUID        NOT NULL,
    event_id        UUID        NOT NULL,
    idempotency_key VARCHAR(80) NOT NULL,
    status          VARCHAR(10) NOT NULL DEFAULT 'ACTIVE',
    expires_at      TIMESTAMPTZ NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ux_holds_idempotency UNIQUE (user_id, idempotency_key),
    CONSTRAINT ck_holds_status CHECK (status IN ('ACTIVE', 'RELEASED', 'SOLD'))
);

-- A user has at most one active hold per event.
CREATE UNIQUE INDEX ux_holds_active ON holds (user_id, event_id) WHERE status = 'ACTIVE';
CREATE INDEX ix_holds_expiry ON holds (event_id, expires_at) WHERE status = 'ACTIVE';

-- One row per seat that is held or sold. The primary key makes it impossible to claim a seat twice.
CREATE TABLE seat_claims (
    event_id    UUID         NOT NULL,
    seat_id     VARCHAR(160) NOT NULL,
    hold_id     UUID         NOT NULL REFERENCES holds (id) ON DELETE CASCADE,
    sector_id   VARCHAR(60)  NOT NULL,
    sector_name VARCHAR(120) NOT NULL,
    -- Standing places have no row or number.
    row_label   VARCHAR(10),
    seat_number INTEGER,
    gate        VARCHAR(20)  NOT NULL,
    -- Final price in cents, fixed when the seat is held.
    price       BIGINT       NOT NULL,
    PRIMARY KEY (event_id, seat_id)
);

CREATE INDEX ix_seat_claims_hold ON seat_claims (hold_id);
