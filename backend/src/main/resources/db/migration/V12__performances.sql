-- Every performance is sold on its own: inventory, holds, orders and tickets belong to one.

ALTER TABLE event_performances ADD COLUMN id UUID NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE event_performances ALTER COLUMN id DROP DEFAULT;
ALTER TABLE event_performances ADD CONSTRAINT ux_event_performances_id UNIQUE (id);

ALTER TABLE holds ADD COLUMN performance_id UUID;
ALTER TABLE seat_claims ADD COLUMN performance_id UUID;
ALTER TABLE orders ADD COLUMN performance_id UUID;
ALTER TABLE tickets ADD COLUMN performance_id UUID;

-- One-time backfill of what was sold before. It reads the catalog table only here, while moving
-- the data. Until now only the first performance was sold, so that is the one holds belong to;
-- orders and tickets kept the date they were sold for.
CREATE TEMPORARY TABLE first_performances ON COMMIT DROP AS
    SELECT DISTINCT ON (event_id) event_id, id
    FROM event_performances
    ORDER BY event_id, starts_at;

UPDATE holds h SET performance_id =
    COALESCE((SELECT f.id FROM first_performances f WHERE f.event_id = h.event_id), h.event_id);

UPDATE seat_claims c SET performance_id = h.performance_id FROM holds h WHERE h.id = c.hold_id;

UPDATE orders o SET performance_id = COALESCE(
    (SELECT p.id FROM event_performances p WHERE p.event_id = o.event_id AND p.starts_at = o.starts_at),
    (SELECT f.id FROM first_performances f WHERE f.event_id = o.event_id),
    o.event_id);

UPDATE tickets t SET performance_id = o.performance_id FROM orders o WHERE o.id = t.order_id;
UPDATE tickets SET performance_id = event_id WHERE performance_id IS NULL;

ALTER TABLE holds ALTER COLUMN performance_id SET NOT NULL;
ALTER TABLE seat_claims ALTER COLUMN performance_id SET NOT NULL;
ALTER TABLE orders ALTER COLUMN performance_id SET NOT NULL;
ALTER TABLE tickets ALTER COLUMN performance_id SET NOT NULL;

-- A seat of a performance can be claimed once.
ALTER TABLE seat_claims DROP CONSTRAINT seat_claims_pkey;
ALTER TABLE seat_claims ADD CONSTRAINT seat_claims_pkey PRIMARY KEY (performance_id, seat_id);

DROP INDEX ux_holds_active;
CREATE UNIQUE INDEX ux_holds_active ON holds (user_id, performance_id) WHERE status = 'ACTIVE';
DROP INDEX ix_holds_expiry;
CREATE INDEX ix_holds_expiry ON holds (performance_id, expires_at) WHERE status = 'ACTIVE';

DROP INDEX ux_tickets_seat;
CREATE UNIQUE INDEX ux_tickets_seat ON tickets (performance_id, seat_id) WHERE voided_at IS NULL;
