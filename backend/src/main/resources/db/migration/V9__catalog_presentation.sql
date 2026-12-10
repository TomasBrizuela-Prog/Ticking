-- Catalog module: how an event is shown on the public site (poster, hero banner, rankings).
-- Organizer events have none and use the default design.
ALTER TABLE events ADD COLUMN presentation JSONB;
