-- Venues module: each venue is the parametric spec the 3D view is generated from.

CREATE TABLE venues (
    id         VARCHAR(60)  PRIMARY KEY,
    name       VARCHAR(160) NOT NULL,
    city       VARCHAR(60)  NOT NULL,
    spec       JSONB        NOT NULL,
    updated_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_venues_id CHECK (id ~ '^[a-z0-9-]+$')
);
