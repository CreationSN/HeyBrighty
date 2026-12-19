CREATE TABLE identity.profiles (
 user_id uuid PRIMARY KEY REFERENCES identity.users(id) ON DELETE CASCADE,
 display_name text NOT NULL DEFAULT '',
 avatar_url text,
 language text NOT NULL DEFAULT 'fi',
 time_zone text NOT NULL DEFAULT 'Europe/Helsinki',
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT profiles_display_name_length CHECK (char_length(display_name) <= 100),
 CONSTRAINT profiles_language CHECK (language IN ('fi', 'en'))
);

CREATE TABLE identity.consents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
 purpose text NOT NULL,
 granted boolean NOT NULL,
 policy_version text NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT consent_purpose CHECK (purpose IN ('marketing', 'analytics', 'ai_personalization'))
);
CREATE INDEX consents_user_latest_idx ON identity.consents(user_id, purpose, recorded_at DESC);

CREATE TABLE identity.device_tokens (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
 platform text NOT NULL,
 token text NOT NULL UNIQUE,
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT device_platform CHECK (platform IN ('ios', 'android'))
);
CREATE INDEX device_tokens_user_active_idx ON identity.device_tokens(user_id) WHERE active;

CREATE TABLE identity.deletion_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
 status text NOT NULL DEFAULT 'queued',
 requested_at timestamptz NOT NULL DEFAULT now(),
 completed_at timestamptz,
 CONSTRAINT deletion_status CHECK (status IN ('queued', 'processing', 'completed', 'blocked'))
);
