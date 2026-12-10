-- Notifications module: e-mails waiting to be sent. A row is written in the same transaction as
-- what causes it, so no purchase is left without its e-mail even if the mail server is down.

CREATE TABLE email_outbox (
    id              UUID         PRIMARY KEY,
    idempotency_key VARCHAR(120) NOT NULL,
    kind            VARCHAR(10)  NOT NULL,
    order_id        UUID         NOT NULL,
    recipient       VARCHAR(254) NOT NULL,
    event_name      VARCHAR(160) NOT NULL,
    venue_label     VARCHAR(240) NOT NULL,
    starts_at       TIMESTAMPTZ  NOT NULL,
    total           BIGINT       NOT NULL,
    status          VARCHAR(10)  NOT NULL DEFAULT 'PENDING',
    attempts        INTEGER      NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    sent_at         TIMESTAMPTZ,
    CONSTRAINT ux_email_outbox_key UNIQUE (idempotency_key),
    CONSTRAINT ck_email_outbox_kind CHECK (kind IN ('TICKETS', 'REFUND')),
    CONSTRAINT ck_email_outbox_status CHECK (status IN ('PENDING', 'SENT', 'FAILED'))
);

CREATE INDEX ix_email_outbox_due ON email_outbox (next_attempt_at) WHERE status = 'PENDING';
CREATE INDEX ix_email_outbox_order ON email_outbox (order_id);
