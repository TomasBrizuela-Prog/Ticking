-- Accounts: e-mail verification, password reset and the e-mails they need.

ALTER TABLE users
    ADD COLUMN email_verified_at    TIMESTAMPTZ,
    -- When each link was last asked for, to send at most one per minute.
    ADD COLUMN verification_sent_at TIMESTAMPTZ,
    ADD COLUMN reset_requested_at   TIMESTAMPTZ;

-- Google only reports accounts whose address it verified.
UPDATE users SET email_verified_at = created_at WHERE google_subject IS NOT NULL;

-- Password reset links: single use, and only the hash of each is kept.
CREATE TABLE password_reset_tokens (
    token_hash CHAR(64)    PRIMARY KEY,
    user_id    UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at    TIMESTAMPTZ
);
CREATE INDEX ix_password_reset_tokens_user ON password_reset_tokens (user_id);

-- Notifications module: e-mails about an account carry no order. Their link is made when they
-- are sent, so no secret waits in the outbox.
ALTER TABLE email_outbox
    ADD COLUMN account_id UUID,
    ALTER COLUMN order_id DROP NOT NULL,
    ALTER COLUMN event_name DROP NOT NULL,
    ALTER COLUMN venue_label DROP NOT NULL,
    ALTER COLUMN starts_at DROP NOT NULL,
    ALTER COLUMN total DROP NOT NULL,
    DROP CONSTRAINT ck_email_outbox_kind,
    ADD CONSTRAINT ck_email_outbox_kind CHECK (
        (kind IN ('TICKETS', 'REFUND', 'LATE_REFUND') AND order_id IS NOT NULL)
        OR (kind IN ('VERIFY_EMAIL', 'RESET_PASSWORD') AND account_id IS NOT NULL));
