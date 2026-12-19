-- Catalog module: practical information of an event, when it was first published and the events
-- picked for the home page.

ALTER TABLE events
    ADD COLUMN doors_open   TIME,
    ADD COLUMN address      VARCHAR(200),
    ADD COLUMN minimum_age  INTEGER,
    ADD COLUMN published_at TIMESTAMPTZ,
    ADD CONSTRAINT ck_events_minimum_age CHECK (minimum_age BETWEEN 0 AND 99);

UPDATE events SET published_at = now() WHERE status = 'PUBLISHED';

CREATE INDEX ix_event_performances_starts ON event_performances (starts_at, event_id);

CREATE TABLE featured_events (
    event_id UUID    PRIMARY KEY REFERENCES events (id) ON DELETE CASCADE,
    position INTEGER NOT NULL UNIQUE
);
