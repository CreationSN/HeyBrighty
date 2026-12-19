CREATE SCHEMA marketing;
CREATE SCHEMA notifications;
CREATE SCHEMA ai;
CREATE SCHEMA operations;

CREATE TABLE marketing.campaigns (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 business_id uuid NOT NULL REFERENCES business.accounts(id) ON DELETE CASCADE,
 created_by uuid NOT NULL REFERENCES identity.users(id),
 title_fi text NOT NULL,
 title_en text NOT NULL,
 message_fi text NOT NULL,
 message_en text NOT NULL,
 offer_fi text NOT NULL,
 offer_en text NOT NULL,
 audience_type text NOT NULL,
 audience_inactive_days integer,
 status text NOT NULL DEFAULT 'draft',
 version integer NOT NULL DEFAULT 1,
 budget_cents integer,
 starts_at timestamptz,
 ends_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT campaign_status CHECK (status IN ('draft', 'approved', 'scheduled', 'running', 'completed', 'cancelled')),
 CONSTRAINT campaign_audience_type CHECK (audience_type IN ('all_consented', 'inactive')),
 CONSTRAINT campaign_inactive_days CHECK (
   (audience_type='all_consented' AND audience_inactive_days IS NULL)
   OR (audience_type='inactive' AND audience_inactive_days BETWEEN 1 AND 365)
 ),
 CONSTRAINT campaign_budget CHECK (budget_cents IS NULL OR budget_cents >= 0),
 CONSTRAINT campaign_time_window CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);
CREATE INDEX campaigns_business_recent_idx ON marketing.campaigns(business_id, created_at DESC);

CREATE TABLE marketing.campaign_versions (
 campaign_id uuid NOT NULL REFERENCES marketing.campaigns(id) ON DELETE CASCADE,
 version integer NOT NULL,
 snapshot jsonb NOT NULL,
 actor_user_id uuid NOT NULL REFERENCES identity.users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (campaign_id, version)
);

CREATE TABLE marketing.campaign_approvals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 campaign_id uuid NOT NULL REFERENCES marketing.campaigns(id) ON DELETE CASCADE,
 version integer NOT NULL,
 actor_user_id uuid NOT NULL REFERENCES identity.users(id),
 decision text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT campaign_approval_decision CHECK (decision IN ('approved', 'revoked', 'cancelled'))
);
CREATE INDEX campaign_approvals_campaign_idx ON marketing.campaign_approvals(campaign_id, created_at DESC);

CREATE TABLE marketing.campaign_audience (
 campaign_id uuid NOT NULL,
 version integer NOT NULL,
 membership_id uuid NOT NULL REFERENCES loyalty.memberships(id),
 selected_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (campaign_id, version, membership_id),
 FOREIGN KEY (campaign_id, version) REFERENCES marketing.campaign_versions(campaign_id, version) ON DELETE CASCADE
);

CREATE TABLE marketing.campaign_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 campaign_id uuid NOT NULL REFERENCES marketing.campaigns(id) ON DELETE CASCADE,
 membership_id uuid REFERENCES loyalty.memberships(id),
 event_type text NOT NULL,
 provider_reference text,
 occurred_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT campaign_event_type CHECK (event_type IN ('accepted', 'opened', 'visited', 'redeemed', 'skipped', 'failed'))
);
CREATE INDEX campaign_events_campaign_idx ON marketing.campaign_events(campaign_id, event_type, occurred_at);

CREATE TABLE notifications.inbox (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
 message_type text NOT NULL,
 title_fi text NOT NULL,
 title_en text NOT NULL,
 body_fi text NOT NULL,
 body_en text NOT NULL,
 business_id uuid REFERENCES business.accounts(id) ON DELETE SET NULL,
 source_type text,
 source_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 read_at timestamptz
);
CREATE INDEX inbox_user_recent_idx ON notifications.inbox(user_id, created_at DESC);

CREATE TABLE ai.conversations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
 business_id uuid REFERENCES business.accounts(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_conversations_user_idx ON ai.conversations(user_id, updated_at DESC);

CREATE TABLE ai.messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 conversation_id uuid NOT NULL REFERENCES ai.conversations(id) ON DELETE CASCADE,
 role text NOT NULL,
 content text NOT NULL,
 provider text NOT NULL,
 evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT ai_message_role CHECK (role IN ('user', 'assistant'))
);
CREATE INDEX ai_messages_conversation_idx ON ai.messages(conversation_id, created_at);

CREATE TABLE ai.reports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 business_id uuid NOT NULL REFERENCES business.accounts(id) ON DELETE CASCADE,
 actor_user_id uuid NOT NULL REFERENCES identity.users(id),
 report_type text NOT NULL,
 locale text NOT NULL,
 provider text NOT NULL,
 content jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT ai_report_locale CHECK (locale IN ('fi', 'en'))
);

CREATE TABLE ai.feedback (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
 conversation_id uuid REFERENCES ai.conversations(id) ON DELETE SET NULL,
 message_id uuid REFERENCES ai.messages(id) ON DELETE SET NULL,
 reason text NOT NULL,
 details text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'received',
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT ai_feedback_status CHECK (status IN ('received', 'reviewing', 'resolved'))
);

CREATE TABLE operations.platform_roles (
 user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
 role text NOT NULL,
 active boolean NOT NULL DEFAULT true,
 granted_by uuid REFERENCES identity.users(id),
 granted_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id, role),
 CONSTRAINT platform_role CHECK (role IN ('support', 'admin'))
);

CREATE TABLE operations.audit_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 actor_user_id uuid REFERENCES identity.users(id),
 business_id uuid REFERENCES business.accounts(id) ON DELETE SET NULL,
 action text NOT NULL,
 target_type text NOT NULL,
 target_id text,
 metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_events_business_idx ON operations.audit_events(business_id, created_at DESC);

CREATE TABLE operations.outbox_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 event_type text NOT NULL,
 schema_version integer NOT NULL DEFAULT 1,
 business_id uuid REFERENCES business.accounts(id) ON DELETE SET NULL,
 aggregate_id text NOT NULL,
 correlation_id text NOT NULL,
 payload jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 published_at timestamptz
);
CREATE INDEX outbox_unpublished_idx ON operations.outbox_events(created_at) WHERE published_at IS NULL;

CREATE TABLE operations.jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 job_type text NOT NULL,
 job_key text UNIQUE NOT NULL,
 payload jsonb NOT NULL,
 status text NOT NULL DEFAULT 'pending',
 attempts integer NOT NULL DEFAULT 0,
 available_at timestamptz NOT NULL DEFAULT now(),
 lease_expires_at timestamptz,
 completed_at timestamptz,
 last_error text,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT job_status CHECK (status IN ('pending', 'leased', 'completed', 'quarantined'))
);
CREATE INDEX jobs_ready_idx ON operations.jobs(available_at) WHERE status='pending';
