-- Auth module: accounts, roles, producer organizations, staff assignments and refresh tokens.

CREATE TABLE users (
    id             UUID PRIMARY KEY,
    email          VARCHAR(254) NOT NULL,
    display_name   VARCHAR(120) NOT NULL,
    password_hash  VARCHAR(100),
    google_subject VARCHAR(255),
    created_at     TIMESTAMPTZ  NOT NULL,
    -- Emails are stored in lower case, so this constraint is case insensitive in practice.
    CONSTRAINT uq_users_email UNIQUE (email),
    CONSTRAINT uq_users_google_subject UNIQUE (google_subject),
    CONSTRAINT ck_users_email_lower CHECK (email = lower(email)),
    CONSTRAINT ck_users_has_credential CHECK (password_hash IS NOT NULL OR google_subject IS NOT NULL)
);

CREATE TABLE roles (
    name        VARCHAR(20) PRIMARY KEY,
    description VARCHAR(200) NOT NULL
);

INSERT INTO roles (name, description) VALUES
    ('CUSTOMER', 'Buys tickets and manages their own account'),
    ('STAFF', 'Validates tickets at the events they are assigned to'),
    ('PRODUCER', 'Manages the events of their organization'),
    ('ADMIN', 'Operates the whole platform');

CREATE TABLE user_roles (
    user_id UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    role    VARCHAR(20) NOT NULL REFERENCES roles (name),
    PRIMARY KEY (user_id, role)
);

CREATE TABLE organizations (
    id   UUID PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    CONSTRAINT uq_organizations_name UNIQUE (name)
);

CREATE TABLE organization_members (
    organization_id UUID NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    PRIMARY KEY (organization_id, user_id)
);
CREATE INDEX ix_organization_members_user ON organization_members (user_id);

CREATE TABLE event_staff_assignments (
    user_id  UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- Events belong to the catalog module: referenced by id, without a foreign key.
    event_id UUID NOT NULL,
    PRIMARY KEY (user_id, event_id)
);

CREATE TABLE refresh_tokens (
    id         UUID PRIMARY KEY,
    user_id    UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- All tokens rotated from one login share a family, so a stolen token can revoke them all.
    family_id  UUID        NOT NULL,
    token_hash CHAR(64)    NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    CONSTRAINT uq_refresh_tokens_hash UNIQUE (token_hash)
);
CREATE INDEX ix_refresh_tokens_family ON refresh_tokens (family_id);
