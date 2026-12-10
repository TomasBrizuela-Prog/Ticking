-- Catalog module: everything an event needs to be published and sold.

ALTER TABLE events
    ADD COLUMN category    VARCHAR(20)   NOT NULL DEFAULT 'recitales',
    ADD COLUMN description VARCHAR(2000) NOT NULL DEFAULT '',
    -- Uploaded flyer as a data URL.
    ADD COLUMN flyer       TEXT,
    -- Venues belong to the venues module: referenced by id, without a foreign key.
    ADD COLUMN venue_id    VARCHAR(60),
    ADD COLUMN city        VARCHAR(60),
    ADD COLUMN status      VARCHAR(10)   NOT NULL DEFAULT 'DRAFT',
    ADD CONSTRAINT ck_events_status CHECK (status IN ('DRAFT', 'PUBLISHED'));

-- A draft may not have a date yet.
ALTER TABLE events ALTER COLUMN starts_at DROP NOT NULL;

CREATE INDEX ix_events_status ON events (status, starts_at);

CREATE TABLE event_performances (
    event_id  UUID        NOT NULL REFERENCES events (id) ON DELETE CASCADE,
    starts_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (event_id, starts_at)
);

CREATE TABLE event_prices (
    event_id   UUID         NOT NULL REFERENCES events (id) ON DELETE CASCADE,
    zone_id    VARCHAR(60)  NOT NULL,
    zone_name  VARCHAR(120) NOT NULL,
    -- What the producer receives, in cents, before the service fee.
    base_price BIGINT       NOT NULL,
    PRIMARY KEY (event_id, zone_id),
    CONSTRAINT ck_event_prices_base CHECK (base_price >= 0)
);
