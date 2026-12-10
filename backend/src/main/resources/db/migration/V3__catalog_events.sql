-- Catalog module: the minimum an event needs so that ownership can be enforced.

CREATE TABLE events (
    id              UUID PRIMARY KEY,
    -- Organizations belong to the auth module: referenced by id, without a foreign key.
    organization_id UUID         NOT NULL,
    name            VARCHAR(160) NOT NULL,
    venue_name      VARCHAR(160) NOT NULL,
    starts_at       TIMESTAMPTZ  NOT NULL
);
CREATE INDEX ix_events_organization ON events (organization_id);
