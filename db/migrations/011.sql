BEGIN;
ALTER TABLE identity.sessions ADD COLUMN IF NOT EXISTS refresh_digest text,
  ADD COLUMN IF NOT EXISTS refresh_until timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS session_refresh_digest ON identity.sessions(refresh_digest);
COMMIT;
