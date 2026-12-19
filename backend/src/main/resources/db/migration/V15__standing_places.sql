-- Reservations module: the zone of each claimed place, so standing places can be reported by zone
-- without exposing the ids that tell them apart.
ALTER TABLE seat_claims ADD COLUMN zone_id VARCHAR(60);
