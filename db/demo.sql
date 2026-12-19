-- Demo-only seed. Run only against the isolated demo database, never the primary database.
\set ON_ERROR_STOP on
BEGIN;

INSERT INTO identity.users (id, email, status)
SELECT md5('heybrighty-demo-owner-' || n)::uuid,
       'demo.owner' || lpad(n::text, 2, '0') || '@example.test', 'active'
FROM generate_series(1, 20) AS n
ON CONFLICT (id) DO UPDATE SET status='active', updated_at=now();

INSERT INTO identity.users (id, email, status)
SELECT md5('heybrighty-demo-customer-' || n)::uuid,
       'demo.customer' || lpad(n::text, 3, '0') || '@example.test', 'active'
FROM generate_series(1, 100) AS n
ON CONFLICT (id) DO UPDATE SET status='active', updated_at=now();

INSERT INTO identity.profiles (user_id, display_name, language, time_zone)
SELECT id, 'Demo owner ' || lpad(n::text, 2, '0'), CASE WHEN n % 2 = 0 THEN 'fi' ELSE 'en' END, 'Europe/Helsinki'
FROM generate_series(1, 20) AS n
JOIN identity.users u ON u.id=md5('heybrighty-demo-owner-' || n)::uuid
ON CONFLICT (user_id) DO UPDATE
SET display_name=EXCLUDED.display_name, language=EXCLUDED.language, time_zone=EXCLUDED.time_zone;

INSERT INTO identity.profiles (user_id, display_name, language, time_zone)
SELECT id, 'Demo customer ' || lpad(n::text, 3, '0'), CASE WHEN n % 2 = 0 THEN 'fi' ELSE 'en' END, 'Europe/Helsinki'
FROM generate_series(1, 100) AS n
JOIN identity.users u ON u.id=md5('heybrighty-demo-customer-' || n)::uuid
ON CONFLICT (user_id) DO UPDATE
SET display_name=EXCLUDED.display_name, language=EXCLUDED.language, time_zone=EXCLUDED.time_zone;

INSERT INTO business.accounts (
  id, name, slug, description, description_fi, description_en, category, price_level, published
)
SELECT
  md5('heybrighty-demo-business-' || n)::uuid,
  CASE ((n - 1) % 8)
    WHEN 0 THEN 'Aava Kahvila ' || lpad(n::text, 2, '0')
    WHEN 1 THEN 'Koivu Bistro ' || lpad(n::text, 2, '0')
    WHEN 2 THEN 'Pieni Leipomo ' || lpad(n::text, 2, '0')
    WHEN 3 THEN 'Sisu Store ' || lpad(n::text, 2, '0')
    WHEN 4 THEN 'Kajo Studio ' || lpad(n::text, 2, '0')
    WHEN 5 THEN 'Virta Fitness ' || lpad(n::text, 2, '0')
    WHEN 6 THEN 'KotiFix ' || lpad(n::text, 2, '0')
    ELSE 'Satama Ravintola ' || lpad(n::text, 2, '0')
  END,
  format('demo-business-%s', lpad(n::text, 2, '0')),
  'Isolated HeyBrighty demo business.',
  CASE ((n - 1) % 8)
    WHEN 0 THEN 'Paikallisesti paahdettua kahvia ja rauhallinen tila arjen tauoille.'
    WHEN 1 THEN 'Sesongin suomalaisia raaka-aineita ja lämminhenkinen lounas.'
    WHEN 2 THEN 'Käsin leivottua hapanjuurileipää ja tuoreita korvapuusteja.'
    WHEN 3 THEN 'Suomalaista muotoilua ja harkittuja arjen tuotteita.'
    WHEN 4 THEN 'Kauneuspalveluja, joissa yhdistyvät osaaminen ja kiireetön kohtaaminen.'
    WHEN 5 THEN 'Pienryhmäharjoittelua ja valmennusta kaiken tasoisille liikkujille.'
    WHEN 6 THEN 'Luotettavaa kodin huoltoa ja paikallista palvelua.'
    ELSE 'Rento ravintola, jossa tehdään ruokaa lähialueen sesongista.'
  END,
  CASE ((n - 1) % 8)
    WHEN 0 THEN 'Locally roasted coffee and a calm place for a break in your day.'
    WHEN 1 THEN 'A welcoming lunch made with seasonal Finnish ingredients.'
    WHEN 2 THEN 'Handmade sourdough bread and fresh cinnamon rolls.'
    WHEN 3 THEN 'Finnish design and thoughtfully selected everyday goods.'
    WHEN 4 THEN 'Beauty services with skilled care and an unhurried welcome.'
    WHEN 5 THEN 'Small-group training and coaching for every fitness level.'
    WHEN 6 THEN 'Reliable home maintenance from a trusted local team.'
    ELSE 'A relaxed restaurant cooking with the seasons and nearby producers.'
  END,
  CASE ((n - 1) % 8)
    WHEN 0 THEN 'cafe' WHEN 1 THEN 'restaurant' WHEN 2 THEN 'bakery'
    WHEN 4 THEN 'salon' WHEN 7 THEN 'restaurant' ELSE 'other'
  END,
  ((n - 1) % 4) + 1,
  true
FROM generate_series(1, 20) AS n
ON CONFLICT (id) DO UPDATE SET
  name=EXCLUDED.name, description=EXCLUDED.description,
  description_fi=EXCLUDED.description_fi, description_en=EXCLUDED.description_en,
  category=EXCLUDED.category, price_level=EXCLUDED.price_level, published=true, status='active';

INSERT INTO business.roles (business_id, user_id, role, active, revoked_at)
SELECT md5('heybrighty-demo-business-' || n)::uuid,
       md5('heybrighty-demo-owner-' || n)::uuid, 'owner', true, NULL
FROM generate_series(1, 20) AS n
ON CONFLICT (business_id, user_id) DO UPDATE SET role='owner', active=true, revoked_at=NULL;

INSERT INTO business.locations (
  id, business_id, slug, name, address, city, postal_code, country, time_zone,
  published, latitude, longitude
)
SELECT
  md5('heybrighty-demo-location-' || n)::uuid,
  md5('heybrighty-demo-business-' || n)::uuid,
  format('demo-location-%s', lpad(n::text, 2, '0')),
  'Päätoimipaikka ' || lpad(n::text, 2, '0'),
  (ARRAY['Esimerkkikatu', 'Kauppakatu', 'Rantatie', 'Asemakatu'])[((n - 1) % 4) + 1] || ' ' || n,
  (ARRAY['Helsinki', 'Tampere', 'Turku', 'Kuopio', 'Espoo'])[((n - 1) % 5) + 1],
  (ARRAY['00100','33100','20100','70100','02770'])[((n-1)%5)+1], 'FI', 'Europe/Helsinki', true,
  (ARRAY[60.1699,61.4978,60.4518,62.8924,60.2055])[((n-1)%5)+1] + (n/5)*0.001,
  (ARRAY[24.9384,23.7610,22.2666,27.6783,24.6559])[((n-1)%5)+1] + (n/5)*0.001
FROM generate_series(1, 20) AS n
ON CONFLICT (id) DO UPDATE SET
  business_id=EXCLUDED.business_id, slug=EXCLUDED.slug, name=EXCLUDED.name,
  address=EXCLUDED.address, city=EXCLUDED.city, postal_code=EXCLUDED.postal_code,
  country='FI', time_zone='Europe/Helsinki', published=true,
  latitude=EXCLUDED.latitude, longitude=EXCLUDED.longitude;

INSERT INTO business.opening_hours (location_id, weekday, opens_at, closes_at, closed)
SELECT md5('heybrighty-demo-location-' || business_n)::uuid,
       weekday, time '08:00', time '18:00', false
FROM generate_series(1, 20) AS business_n
CROSS JOIN generate_series(0, 6) AS weekday
ON CONFLICT (location_id, weekday) DO UPDATE
SET opens_at=EXCLUDED.opens_at, closes_at=EXCLUDED.closes_at, closed=false, updated_at=now();

INSERT INTO loyalty.programs (
  id, business_id, name, stamp_target, max_stamps_per_visit,
  reward_title_fi, reward_title_en, reward_terms_fi, reward_terms_en,
  reward_valid_days, active, created_by
)
SELECT
  md5('heybrighty-demo-program-' || n)::uuid,
  md5('heybrighty-demo-business-' || n)::uuid,
  'Kanta-asiakaskortti ' || lpad(n::text, 2, '0'),
  10, 2, 'Ilmainen yllätys', 'A complimentary treat',
  'Yksi valitsemasi tuote.', 'One item of your choice.',
  90, true, md5('heybrighty-demo-owner-' || n)::uuid
FROM generate_series(1, 20) AS n
ON CONFLICT (id) DO UPDATE SET active=true, updated_at=now();

INSERT INTO loyalty.memberships (
  id, program_id, business_id, user_id, stamp_balance, lifetime_stamps,
  marketing_consent, marketing_consent_at, joined_at
)
SELECT
  md5('heybrighty-demo-membership-' || customer_n)::uuid,
  md5('heybrighty-demo-program-' || (((customer_n - 1) % 20) + 1))::uuid,
  md5('heybrighty-demo-business-' || (((customer_n - 1) % 20) + 1))::uuid,
  md5('heybrighty-demo-customer-' || customer_n)::uuid,
  5, 5, true, now() - interval '30 days', now() - interval '60 days'
FROM generate_series(1, 100) AS customer_n
ON CONFLICT (id) DO UPDATE SET
  stamp_balance=5, lifetime_stamps=5, marketing_consent=true,
  marketing_consent_at=now() - interval '30 days';

INSERT INTO identity.consents (
  id, user_id, purpose, granted, policy_version, business_id, program_id, recorded_at
)
SELECT
  md5('heybrighty-demo-consent-' || customer_n)::uuid,
  md5('heybrighty-demo-customer-' || customer_n)::uuid,
  'marketing', true, 'demo-1',
  md5('heybrighty-demo-business-' || (((customer_n - 1) % 20) + 1))::uuid,
  md5('heybrighty-demo-program-' || (((customer_n - 1) % 20) + 1))::uuid,
  now() - interval '30 days'
FROM generate_series(1, 100) AS customer_n
ON CONFLICT (id) DO UPDATE SET granted=true, recorded_at=EXCLUDED.recorded_at;

INSERT INTO loyalty.visits (
  id, membership_id, business_id, location_id, staff_user_id,
  purchase_reference, idempotency_key, request_hash, stamp_count, balance_after, created_at
)
SELECT
  md5('heybrighty-demo-visit-' || customer_n || '-' || visit_n)::uuid,
  md5('heybrighty-demo-membership-' || customer_n)::uuid,
  md5('heybrighty-demo-business-' || (((customer_n - 1) % 20) + 1))::uuid,
  md5('heybrighty-demo-location-' || (((customer_n - 1) % 20) + 1))::uuid,
  md5('heybrighty-demo-owner-' || (((customer_n - 1) % 20) + 1))::uuid,
  format('demo-receipt-%s-%s', customer_n, visit_n),
  format('demo-idempotency-%s-%s', customer_n, visit_n),
  md5(format('demo-request-%s-%s', customer_n, visit_n)),
  1, visit_n, now() - make_interval(days => 6 - visit_n)
FROM generate_series(1, 100) AS customer_n
CROSS JOIN generate_series(1, 5) AS visit_n
ON CONFLICT (id) DO UPDATE SET
  stamp_count=1, balance_after=EXCLUDED.balance_after, created_at=EXCLUDED.created_at;

INSERT INTO loyalty.stamp_ledger (
  id, membership_id, business_id, visit_id, actor_user_id,
  entry_type, amount, balance_after, created_at
)
SELECT
  md5('heybrighty-demo-ledger-' || customer_n || '-' || visit_n)::uuid,
  md5('heybrighty-demo-membership-' || customer_n)::uuid,
  md5('heybrighty-demo-business-' || (((customer_n - 1) % 20) + 1))::uuid,
  md5('heybrighty-demo-visit-' || customer_n || '-' || visit_n)::uuid,
  md5('heybrighty-demo-owner-' || (((customer_n - 1) % 20) + 1))::uuid,
  'stamp_issued', 1, visit_n, now() - make_interval(days => 6 - visit_n)
FROM generate_series(1, 100) AS customer_n
CROSS JOIN generate_series(1, 5) AS visit_n
ON CONFLICT (id) DO UPDATE SET
  entry_type='stamp_issued', amount=1, balance_after=EXCLUDED.balance_after,
  created_at=EXCLUDED.created_at;

INSERT INTO marketing.offers (
  id, business_id, title_fi, title_en, description_fi, description_en,
  coupon_code, status, starts_at, ends_at, created_by
)
SELECT
  md5('heybrighty-demo-offer-' || offer_n)::uuid,
  md5('heybrighty-demo-business-' || (((offer_n - 1) % 20) + 1))::uuid,
  CASE WHEN offer_n % 2 = 0 THEN 'Paikallinen etu' ELSE 'Tervetuloa mukaan' END,
  CASE WHEN offer_n % 2 = 0 THEN 'Local member offer' ELSE 'A welcome treat' END,
  'Näytä etu kassalla kampanjan voimassaoloaikana.',
  'Show this offer at checkout during its validity period.',
  format('DEMO-%s', lpad(offer_n::text, 3, '0')),
  'active', now() - interval '1 day', now() + interval '30 days',
  md5('heybrighty-demo-owner-' || (((offer_n - 1) % 20) + 1))::uuid
FROM generate_series(1, 40) AS offer_n
ON CONFLICT (id) DO UPDATE SET
  status='active', starts_at=EXCLUDED.starts_at, ends_at=EXCLUDED.ends_at;

INSERT INTO notifications.inbox (
  id, user_id, message_type, title_fi, title_en, body_fi, body_en,
  business_id, source_type, created_at
)
SELECT
  md5('heybrighty-demo-notification-' || n)::uuid,
  CASE WHEN n <= 20 THEN md5('heybrighty-demo-owner-' || n)::uuid
       ELSE md5('heybrighty-demo-customer-' || (n - 20))::uuid END,
  'demo.update', 'Paikallinen päivitys', 'A local update',
  'Tutustu tämän viikon paikallisiin etuihin.',
  'Explore this week’s local member offers.',
  md5('heybrighty-demo-business-' || (((n - 1) % 20) + 1))::uuid,
  'offer', now() - make_interval(days => n % 14)
FROM generate_series(1, 30) AS n
ON CONFLICT (id) DO UPDATE SET body_fi=EXCLUDED.body_fi, body_en=EXCLUDED.body_en;

INSERT INTO ai.conversations (id, user_id, business_id, created_at, updated_at)
SELECT
  md5('heybrighty-demo-conversation-' || n)::uuid,
  md5('heybrighty-demo-customer-' || n)::uuid,
  md5('heybrighty-demo-business-' || n)::uuid,
  now() - interval '2 days', now()
FROM generate_series(1, 20) AS n
ON CONFLICT (id) DO UPDATE SET updated_at=EXCLUDED.updated_at;

INSERT INTO ai.messages (id, conversation_id, role, content, provider, evidence)
SELECT
  md5('heybrighty-demo-message-' || n || '-' || message_n)::uuid,
  md5('heybrighty-demo-conversation-' || n)::uuid,
  CASE WHEN message_n=1 THEN 'user' ELSE 'assistant' END,
  CASE WHEN message_n=1 THEN 'How can I make my next visit count?'
       ELSE 'Your current loyalty card progress is based on verified visits in the demo database.' END,
  'template', '[]'::jsonb
FROM generate_series(1, 20) AS n
CROSS JOIN generate_series(1, 2) AS message_n
ON CONFLICT (id) DO UPDATE SET content=EXCLUDED.content;

INSERT INTO marketing.campaigns (
  id, business_id, created_by, title_fi, title_en, message_fi, message_en,
  offer_fi, offer_en, audience_type, status, version, starts_at, ends_at
)
SELECT
  md5('heybrighty-demo-campaign-' || n)::uuid,
  md5('heybrighty-demo-business-' || n)::uuid,
  md5('heybrighty-demo-owner-' || n)::uuid,
  'Paikallinen kanta-asiakasetu ' || n, 'Local member offer ' || n,
  'Kiitos kun tuet paikallista yritystä.', 'Thank you for supporting a local business.',
  'Tutustu aktiiviseen kanta-asiakasetuun.', 'Explore the active loyalty offer.',
  'all_consented', 'approved', 1, now() - interval '1 day', now() + interval '30 days'
FROM generate_series(1, 15) AS n
ON CONFLICT (id) DO UPDATE SET status='approved', version=1, ends_at=EXCLUDED.ends_at;

INSERT INTO marketing.campaign_versions (campaign_id, version, snapshot, actor_user_id)
SELECT
  md5('heybrighty-demo-campaign-' || n)::uuid, 1,
  jsonb_build_object('demo', true, 'title_en', 'Local member offer ' || n),
  md5('heybrighty-demo-owner-' || n)::uuid
FROM generate_series(1, 15) AS n
ON CONFLICT (campaign_id, version) DO UPDATE SET snapshot=EXCLUDED.snapshot;

INSERT INTO marketing.campaign_approvals (id, campaign_id, version, actor_user_id, decision)
SELECT
  md5('heybrighty-demo-campaign-approval-' || n)::uuid,
  md5('heybrighty-demo-campaign-' || n)::uuid, 1,
  md5('heybrighty-demo-owner-' || n)::uuid, 'approved'
FROM generate_series(1, 15) AS n
ON CONFLICT (id) DO NOTHING;

INSERT INTO marketing.campaign_audience (campaign_id, version, membership_id)
SELECT
  md5('heybrighty-demo-campaign-' || n)::uuid, 1,
  md5('heybrighty-demo-membership-' || customer_n)::uuid
FROM generate_series(1, 15) AS n
JOIN generate_series(1, 100) AS customers(customer_n)
  ON ((customer_n - 1) % 20) + 1 = n
ON CONFLICT (campaign_id, version, membership_id) DO NOTHING;

INSERT INTO ai.reports (id, business_id, actor_user_id, report_type, locale, provider, content)
SELECT
  md5('heybrighty-demo-seo-report-' || n)::uuid,
  md5('heybrighty-demo-business-' || n)::uuid,
  md5('heybrighty-demo-owner-' || n)::uuid,
  'seo', CASE WHEN n % 2 = 0 THEN 'fi' ELSE 'en' END, 'rule-based',
  jsonb_build_object(
    'demo', true,
    'summary', CASE WHEN n % 2 = 0 THEN 'Profiilin tiedot ovat esimerkkisisältöä.'
                    ELSE 'This is sample profile content for the isolated demo.' END,
    'suggestions', jsonb_build_array('Review opening hours', 'Add accurate local descriptions')
  )
FROM generate_series(1, 20) AS n
ON CONFLICT (id) DO UPDATE SET content=EXCLUDED.content;

INSERT INTO business.reviews (
  id, business_id, location_id, user_id, rating, content_fi, content_en, status
)
SELECT
  md5('heybrighty-demo-review-' || customer_n)::uuid,
  md5('heybrighty-demo-business-' || (((customer_n - 1) % 20) + 1))::uuid,
  md5('heybrighty-demo-location-' || (((customer_n - 1) % 20) + 1))::uuid,
  md5('heybrighty-demo-customer-' || customer_n)::uuid,
  3 + (customer_n % 3),
  'Esimerkkipalaute eristetyssä demoympäristössä.',
  'Sample feedback from the isolated demo environment.',
  'approved'
FROM generate_series(1, 100) AS customer_n
ON CONFLICT (id) DO UPDATE SET
  rating=EXCLUDED.rating, content_fi=EXCLUDED.content_fi,
  content_en=EXCLUDED.content_en, status='approved';

INSERT INTO identity.users(id,email,status)
SELECT md5('heybrighty-demo-' || r)::uuid, 'demo.' || r || '@example.test', 'active'
FROM (VALUES ('employee'),('admin')) AS roles(r) ON CONFLICT(id) DO NOTHING;
INSERT INTO identity.profiles(user_id,display_name,language)
SELECT md5('heybrighty-demo-' || r)::uuid, 'Demo ' || r, 'en'
FROM (VALUES ('employee'),('admin')) AS roles(r) ON CONFLICT(user_id) DO NOTHING;
INSERT INTO business.roles(business_id,user_id,role)
VALUES(md5('heybrighty-demo-business-1')::uuid, md5('heybrighty-demo-employee')::uuid,'staff')
ON CONFLICT DO NOTHING;
INSERT INTO business.location_members(location_id,user_id,assigned_by)
VALUES(md5('heybrighty-demo-location-1')::uuid, md5('heybrighty-demo-employee')::uuid,
       md5('heybrighty-demo-owner-1')::uuid) ON CONFLICT DO NOTHING;
INSERT INTO operations.platform_roles(user_id,role)
VALUES(md5('heybrighty-demo-admin')::uuid,'admin') ON CONFLICT DO NOTHING;
-- Kuopio demo restaurant
UPDATE business.accounts SET name='Kallansilta Bistro (Demo)', category='restaurant',
  description='Fictional lakeside bistro serving salmon soup and rye bread in Kuopio.',
  description_en='Fictional lakeside bistro serving salmon soup and rye bread in Kuopio.',
  description_fi='Kuvitteellinen järvenrantabistro Kuopiossa. Tarjolla lohikeittoa ja ruisleipää.'
WHERE id=md5('heybrighty-demo-business-4')::uuid;
UPDATE business.locations SET name='Kallansilta', address='Demoranta 4'
WHERE slug='demo-location-04';
UPDATE marketing.offers SET title_en='20% off salmon soup', title_fi='Lohikeitto −20 %',
  description_en='Show this demo offer at checkout. One bowl per visit, rye bread included.',
  description_fi='Näytä demoetu kassalla. Yksi annos käyntiä kohden, sisältää ruisleivän.',
  starts_at=now()-interval '1 day', ends_at=now()+interval '30 days', status='active'
WHERE id=md5('heybrighty-demo-offer-4')::uuid;
COMMIT;
