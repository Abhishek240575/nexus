-- Events: online or in-person gatherings, optionally hosted by a community, with RSVPs, a waitlist and reminders.
CREATE TABLE IF NOT EXISTS events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  community_id UUID REFERENCES communities(id) ON DELETE CASCADE,
  title        VARCHAR(120) NOT NULL,
  description  VARCHAR(2000) NOT NULL DEFAULT '',
  starts_at    TIMESTAMPTZ NOT NULL,
  ends_at      TIMESTAMPTZ NOT NULL,
  location_text VARCHAR(200),
  online_url   VARCHAR(500),
  capacity     INTEGER CHECK (capacity IS NULL OR capacity BETWEEN 1 AND 100000),
  status       VARCHAR(10) NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','cancelled')),
  reminded_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS idx_events_upcoming  ON events (starts_at) WHERE status = 'scheduled';
CREATE INDEX IF NOT EXISTS idx_events_host      ON events (host_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_events_community ON events (community_id, starts_at);

CREATE TABLE IF NOT EXISTS event_rsvps (
  event_id   UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status     VARCHAR(10) NOT NULL CHECK (status IN ('going','interested','waitlist')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (event_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_event_rsvps_user ON event_rsvps (user_id, status);

-- Notifications can now carry their own text and point at an event.
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS message  TEXT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS event_id UUID REFERENCES events(id) ON DELETE CASCADE;
