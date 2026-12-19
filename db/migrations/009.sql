BEGIN;

CREATE TABLE marketing.offers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 business_id uuid NOT NULL REFERENCES business.accounts(id) ON DELETE CASCADE,
 title_fi text NOT NULL,
 title_en text NOT NULL,
 description_fi text NOT NULL,
 description_en text NOT NULL,
 coupon_code text NOT NULL UNIQUE,
 status text NOT NULL DEFAULT 'draft',
 starts_at timestamptz NOT NULL DEFAULT now(),
 ends_at timestamptz,
 created_by uuid NOT NULL REFERENCES identity.users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT offer_status CHECK (status IN ('draft', 'active', 'paused', 'expired')),
 CONSTRAINT offer_time_window CHECK (ends_at IS NULL OR ends_at > starts_at)
);
CREATE INDEX offers_business_active_idx
 ON marketing.offers(business_id, starts_at, ends_at) WHERE status='active';

CREATE TABLE business.reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 business_id uuid NOT NULL REFERENCES business.accounts(id) ON DELETE CASCADE,
 location_id uuid NOT NULL REFERENCES business.locations(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
 rating smallint NOT NULL,
 content_fi text NOT NULL DEFAULT '',
 content_en text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'pending',
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT review_rating CHECK (rating BETWEEN 1 AND 5),
 CONSTRAINT review_status CHECK (status IN ('pending', 'approved', 'hidden')),
 UNIQUE (user_id, location_id)
);
CREATE INDEX business_reviews_public_idx
 ON business.reviews(location_id, created_at DESC) WHERE status='approved';

COMMIT;
