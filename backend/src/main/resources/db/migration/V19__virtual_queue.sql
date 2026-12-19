-- Queue module: the settings decide which performances are behind the queue, so they live in the
-- database and are still known when Redis is down. The line itself lives in Redis.
CREATE TABLE queue_settings (
    performance_id             UUID        PRIMARY KEY,
    event_id                   UUID        NOT NULL,
    enabled                    BOOLEAN     NOT NULL,
    opens_at                   TIMESTAMPTZ,
    admission_batch            INTEGER     NOT NULL,
    admission_interval_seconds INTEGER     NOT NULL,
    max_active                 INTEGER     NOT NULL,
    admission_ttl_seconds      INTEGER     NOT NULL,
    updated_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_queue_settings_batch CHECK (admission_batch > 0),
    CONSTRAINT ck_queue_settings_interval CHECK (admission_interval_seconds > 0),
    CONSTRAINT ck_queue_settings_max_active CHECK (max_active > 0),
    CONSTRAINT ck_queue_settings_ttl CHECK (admission_ttl_seconds > 0)
);

CREATE INDEX ix_queue_settings_event ON queue_settings (event_id);
