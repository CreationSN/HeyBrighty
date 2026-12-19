CREATE TABLE business.accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL,
 slug text UNIQUE NOT NULL,
 description text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'active',
 published boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT business_name_length CHECK (char_length(name) BETWEEN 1 AND 120),
 CONSTRAINT business_status CHECK (status IN ('active', 'suspended', 'closed'))
);

CREATE TABLE business.roles (
 business_id uuid NOT NULL REFERENCES business.accounts(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
 role text NOT NULL,
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 revoked_at timestamptz,
 PRIMARY KEY (business_id, user_id),
 CONSTRAINT business_role CHECK (role IN ('owner', 'manager', 'staff'))
);
CREATE INDEX business_roles_user_active_idx ON business.roles(user_id, business_id) WHERE active;

CREATE TABLE business.locations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 business_id uuid NOT NULL REFERENCES business.accounts(id) ON DELETE CASCADE,
 slug text NOT NULL,
 name text NOT NULL,
 address text NOT NULL DEFAULT '',
 city text NOT NULL,
 postal_code text NOT NULL DEFAULT '',
 country text NOT NULL DEFAULT 'FI',
 time_zone text NOT NULL DEFAULT 'Europe/Helsinki',
 published boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (business_id, slug),
 CONSTRAINT location_name_length CHECK (char_length(name) BETWEEN 1 AND 120),
 CONSTRAINT location_city_length CHECK (char_length(city) BETWEEN 1 AND 100),
 CONSTRAINT location_country CHECK (country ~ '^[A-Z]{2}$')
);
CREATE INDEX locations_business_idx ON business.locations(business_id);

CREATE TABLE business.opening_hours (
 location_id uuid NOT NULL REFERENCES business.locations(id) ON DELETE CASCADE,
 weekday smallint NOT NULL,
 opens_at time,
 closes_at time,
 closed boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (location_id, weekday),
 CONSTRAINT opening_hours_weekday CHECK (weekday BETWEEN 0 AND 6),
 CONSTRAINT opening_hours_interval CHECK (
   (closed AND opens_at IS NULL AND closes_at IS NULL)
   OR (NOT closed AND opens_at IS NOT NULL AND closes_at IS NOT NULL AND opens_at <> closes_at)
 )
);

CREATE TABLE business.invitations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 business_id uuid NOT NULL REFERENCES business.accounts(id) ON DELETE CASCADE,
 email text NOT NULL,
 role text NOT NULL,
 token_digest text UNIQUE NOT NULL,
 status text NOT NULL DEFAULT 'pending',
 invited_by uuid NOT NULL REFERENCES identity.users(id),
 accepted_user_id uuid REFERENCES identity.users(id),
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 accepted_at timestamptz,
 CONSTRAINT invitation_role CHECK (role IN ('manager', 'staff')),
 CONSTRAINT invitation_status CHECK (status IN ('pending', 'accepted', 'revoked', 'expired'))
);
CREATE UNIQUE INDEX one_pending_invitation_per_email
 ON business.invitations(business_id, email) WHERE status = 'pending';
CREATE INDEX invitations_business_idx ON business.invitations(business_id, created_at DESC);
