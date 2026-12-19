-- Marketplace: each producer organization connects its own Mercado Pago account.

CREATE TABLE seller_connections (
    -- Organizations belong to the auth module: referenced by id, without a foreign key.
    organization_id UUID         PRIMARY KEY,
    mp_user_id      VARCHAR(40)  NOT NULL,
    -- Both tokens are stored encrypted (AES-GCM), never in clear text.
    access_token    TEXT         NOT NULL,
    refresh_token   TEXT         NOT NULL,
    public_key      VARCHAR(200) NOT NULL,
    status          VARCHAR(10)  NOT NULL DEFAULT 'CONNECTED',
    expires_at      TIMESTAMPTZ  NOT NULL,
    connected_by    UUID         NOT NULL,
    connected_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_seller_connections_status CHECK (status IN ('CONNECTED', 'BROKEN'))
);

CREATE INDEX ix_seller_connections_user ON seller_connections (mp_user_id);

-- One row per authorization started: the state sent to Mercado Pago works once.
CREATE TABLE seller_authorizations (
    state_hash      CHAR(64)    PRIMARY KEY,
    organization_id UUID        NOT NULL,
    user_id         UUID        NOT NULL,
    -- The PKCE verifier, encrypted.
    code_verifier   TEXT        NOT NULL,
    expires_at      TIMESTAMPTZ NOT NULL,
    used_at         TIMESTAMPTZ
);

-- The organization that sells an order, so it is always read and refunded with its account.
ALTER TABLE orders ADD COLUMN organization_id UUID;

-- One-time backfill of what was sold before. It reads the catalog table only here.
UPDATE orders o SET organization_id = e.organization_id FROM events e WHERE e.id = o.event_id;

-- Who did what and when.
CREATE TABLE audit_log (
    id           UUID         PRIMARY KEY,
    occurred_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    -- Null when the system did it on its own.
    actor_id     UUID,
    action       VARCHAR(40)  NOT NULL,
    subject_type VARCHAR(30)  NOT NULL,
    subject_id   VARCHAR(80)  NOT NULL,
    detail       VARCHAR(500)
);

CREATE INDEX ix_audit_log_time ON audit_log (occurred_at DESC);
CREATE INDEX ix_audit_log_action ON audit_log (action, occurred_at DESC);
CREATE INDEX ix_audit_log_actor ON audit_log (actor_id, occurred_at DESC);
