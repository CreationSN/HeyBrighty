CREATE TABLE IF NOT EXISTS business.location_members (
 location_id uuid NOT NULL REFERENCES business.locations(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
 assigned_by uuid NOT NULL REFERENCES identity.users(id),
 assigned_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (location_id, user_id)
);

ALTER TABLE business.locations ADD CONSTRAINT locations_business_id_id_unique UNIQUE (business_id, id);
ALTER TABLE business.invitations ADD CONSTRAINT invitations_business_id_id_unique UNIQUE (business_id, id);

CREATE TABLE business.invitation_locations (
 business_id uuid NOT NULL,
 invitation_id uuid NOT NULL,
 location_id uuid NOT NULL,
 PRIMARY KEY (invitation_id, location_id),
 FOREIGN KEY (business_id, invitation_id)
   REFERENCES business.invitations(business_id, id) ON DELETE CASCADE,
 FOREIGN KEY (business_id, location_id)
   REFERENCES business.locations(business_id, id) ON DELETE CASCADE
);

CREATE SCHEMA loyalty;

CREATE TABLE loyalty.programs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 business_id uuid NOT NULL REFERENCES business.accounts(id) ON DELETE CASCADE,
 name text NOT NULL,
 stamp_target integer NOT NULL,
 max_stamps_per_visit integer NOT NULL DEFAULT 1,
 reward_title_fi text NOT NULL,
 reward_title_en text NOT NULL,
 reward_terms_fi text NOT NULL DEFAULT '',
 reward_terms_en text NOT NULL DEFAULT '',
 reward_valid_days integer NOT NULL DEFAULT 90,
 active boolean NOT NULL DEFAULT true,
 created_by uuid NOT NULL REFERENCES identity.users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT loyalty_program_target CHECK (stamp_target BETWEEN 2 AND 30),
 CONSTRAINT loyalty_program_max_stamps CHECK (max_stamps_per_visit BETWEEN 1 AND 10),
 CONSTRAINT loyalty_program_reward_days CHECK (reward_valid_days BETWEEN 1 AND 365),
 CONSTRAINT loyalty_program_name_length CHECK (char_length(name) BETWEEN 1 AND 100)
);
ALTER TABLE identity.consents
 ADD COLUMN business_id uuid REFERENCES business.accounts(id),
 ADD COLUMN program_id uuid REFERENCES loyalty.programs(id);
CREATE INDEX loyalty_program_business_idx ON loyalty.programs(business_id, active);

CREATE TABLE loyalty.memberships (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 program_id uuid NOT NULL REFERENCES loyalty.programs(id),
 business_id uuid NOT NULL REFERENCES business.accounts(id),
 user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
 stamp_balance integer NOT NULL DEFAULT 0,
 lifetime_stamps integer NOT NULL DEFAULT 0,
 marketing_consent boolean NOT NULL DEFAULT false,
 marketing_consent_at timestamptz,
 joined_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (program_id, user_id),
 CONSTRAINT membership_balances CHECK (stamp_balance >= 0 AND lifetime_stamps >= stamp_balance)
);
CREATE INDEX loyalty_membership_user_idx ON loyalty.memberships(user_id, joined_at DESC);
CREATE INDEX loyalty_membership_business_idx ON loyalty.memberships(business_id, joined_at DESC);

CREATE TABLE loyalty.visits (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 membership_id uuid NOT NULL REFERENCES loyalty.memberships(id),
 business_id uuid NOT NULL REFERENCES business.accounts(id),
 location_id uuid NOT NULL REFERENCES business.locations(id),
 staff_user_id uuid NOT NULL REFERENCES identity.users(id),
 purchase_reference text NOT NULL,
 idempotency_key text NOT NULL,
 request_hash text NOT NULL,
 stamp_count integer NOT NULL,
 balance_after integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (membership_id, idempotency_key),
 UNIQUE (business_id, location_id, purchase_reference),
 CONSTRAINT visit_stamp_count CHECK (stamp_count BETWEEN 1 AND 10)
);
CREATE INDEX loyalty_visits_member_idx ON loyalty.visits(membership_id, created_at DESC);

CREATE TABLE loyalty.rewards (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 membership_id uuid NOT NULL REFERENCES loyalty.memberships(id),
 business_id uuid NOT NULL REFERENCES business.accounts(id),
 program_id uuid NOT NULL REFERENCES loyalty.programs(id),
 source_visit_id uuid REFERENCES loyalty.visits(id),
 title_fi text NOT NULL,
 title_en text NOT NULL,
 terms_fi text NOT NULL,
 terms_en text NOT NULL,
 status text NOT NULL DEFAULT 'available',
 unlocked_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 redeemed_at timestamptz,
 CONSTRAINT reward_status CHECK (status IN ('available', 'redeemed', 'expired', 'void'))
);
CREATE INDEX loyalty_rewards_member_idx ON loyalty.rewards(membership_id, status, expires_at);

CREATE TABLE loyalty.scan_tokens (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 token_digest text UNIQUE NOT NULL,
 membership_id uuid NOT NULL REFERENCES loyalty.memberships(id),
 business_id uuid NOT NULL REFERENCES business.accounts(id),
 location_id uuid NOT NULL REFERENCES business.locations(id),
 purpose text NOT NULL,
 reward_id uuid REFERENCES loyalty.rewards(id),
 expires_at timestamptz NOT NULL,
 consumed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT scan_token_purpose CHECK (purpose IN ('earn', 'redeem')),
 CONSTRAINT scan_token_reward CHECK (
   (purpose = 'earn' AND reward_id IS NULL) OR
   (purpose = 'redeem' AND reward_id IS NOT NULL)
 )
);
CREATE INDEX scan_tokens_active_idx ON loyalty.scan_tokens(expires_at) WHERE consumed_at IS NULL;

CREATE TABLE loyalty.stamp_ledger (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 membership_id uuid NOT NULL REFERENCES loyalty.memberships(id),
 business_id uuid NOT NULL REFERENCES business.accounts(id),
 visit_id uuid REFERENCES loyalty.visits(id),
 reward_id uuid REFERENCES loyalty.rewards(id),
 actor_user_id uuid REFERENCES identity.users(id),
 entry_type text NOT NULL,
 amount integer NOT NULL,
 balance_after integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT stamp_ledger_type CHECK (
   entry_type IN ('stamp_issued', 'reward_unlocked', 'reward_redeemed', 'correction')
 ),
 CONSTRAINT stamp_ledger_balance CHECK (balance_after >= 0)
);
CREATE INDEX stamp_ledger_membership_idx ON loyalty.stamp_ledger(membership_id, created_at DESC);

CREATE TABLE loyalty.redemptions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 reward_id uuid NOT NULL REFERENCES loyalty.rewards(id),
 membership_id uuid NOT NULL REFERENCES loyalty.memberships(id),
 business_id uuid NOT NULL REFERENCES business.accounts(id),
 location_id uuid NOT NULL REFERENCES business.locations(id),
 staff_user_id uuid NOT NULL REFERENCES identity.users(id),
 idempotency_key text NOT NULL,
 request_hash text NOT NULL,
 redeemed_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (reward_id),
 UNIQUE (reward_id, idempotency_key)
);
