HeyBrighty | Master implementation prompt for Codex
The scope is a working Finnish pilot, tested release candidates and a documented path to both
stores. Treat this as a build assignment.
1. Start work now
Act as the senior mobile, backend, product and QA engineer for HeyBrighty. Inspect the
repository, current branch, user changes, instructions, dependencies, tests and supplied assets
first. Preserve existing work. Use the existing implementation where compatible. For an empty
repository scaffold the project. If available, read HeyBrighty-Brand-Guide.pdf and
HeyBrighty-Finland-Plan.pdf. Use the guide for identity and the plan for product intent. The
following requirements are self-contained.
Write a short implementation plan and start coding in the same session. Work through the
milestones below in order. Deliver running software, migrations, tests, documentation and
reproducible builds. Keep docs/STATUS.md updated with completed requirements, actual
commands, results, blockers and next steps so later sessions can resume. Do not stop at
scaffolding, mock screens or a plan. At a context limit save state and an exact resume
instruction. If blocked by a credential, implement its adapter, local test path and setup guide,
then continue all independent work.
Never overwrite unrelated files, reset a live database, buy services, send live campaigns, sign
agreements, upload private code to cloud services, submit builds or publish without explicit
owner authorization. Use a separate development environment. Never request signing keys or
service credentials in chat. Document where the owner can enter secrets securely. Do not imply
tests passed without evidence.
2. Product and launch scope
Brand HeyBrighty. Assistant Brighty. Tagline “A brighter way to grow.” Independent application
with its own API, data, in-app inbox, scheduling and public directory. No dependency on
previous products or external chat bots. Launch in Kuopio, Finland, for five independent cafés.
Support Finnish and English throughout. Start with one cross-platform phone app containing
customer, staff and owner modes. Add a responsive owner web dashboard and public business
pages. Use a dedicated, restricted support view for platform operators.
The key outcome is one useful, verifiable recommendation each morning. The owner opens
Today, sees an observation, checks its evidence, asks Brighty a follow-up, reviews a bilingual
draft and approves or dismisses it. Later the owner sees actual results. Customers discover
businesses, join programmes and collect rewards. A merchant may use discovery and Brighty
without enabling loyalty.
Deliver a free pilot. No subscription purchase, billing links, paid unlocks or card collection in
mobile at launch. Keep candidate monthly per-location prices in internal planning only. Free €0
through 100 members, Starter €14.90 through 500, Growth €29.90 through 2,000, Pro €59.90
through 5,000. Never lock an existing member out of earned rewards. Before monetisation,
document applicable Apple and Google billing rules, entitlements, taxes, receipts, refunds and
restore flows for the chosen business model. Do not assume a payment provider is permitted for
digital features.
3. Engineering foundation
Use a hybrid architecture in one monorepo. The core API is a modular monolith. Deploy
Brighty, the background worker and the scheduler independently. Choose a currently
supported stable Expo SDK, matching React Native and React versions, TypeScript strict
mode, Expo Router, development builds and EAS build profiles. Verify compatibility using
official docs, use expo install for native dependencies, pin toolchains and commit
lockfiles. Do not mix package managers. Use Next.js for the web, FastAPI with typed
request/response models, PostgreSQL and Supabase Auth or an equivalent
local-compatible provider. Use SQL migrations with one source of truth. Use a persistent
PostgreSQL job queue and transactional outbox with a separate Python worker. Use EU
hosting for the pilot where available and document actual regions, subprocessors and
data flows. Avoid extra infrastructure until justified.
Suggested structure, adapt to existing conventions.
- apps/mobile — phone UI, secure session, permissions, QR, notifications, links
- apps/web — public site, owner workspace, support and deletion routes
- services/core-api — identity, tenants, loyalty, campaign approval, discovery and the
public chat endpoint
- services/ai-service — private Brighty FastAPI service, retrieval, model adapters and
evaluation
- services/scheduler — time-based triggers that enqueue work without running it inline
- services/worker — analytics, briefings, dispatch, expiry, retry and deletion jobs
- packages — versioned event contracts, generated OpenAPI client, tokens, translation
catalogues and validation
- db — migrations, tenant policies, fixtures and reconciliation queries
- infra — local services, CI, deployment templates and environment examples
- tests — integration, cross-platform flows, AI evaluations and load smoke tests
- docs — architecture diagrams, setup, runbooks, privacy inventory and release
evidence
Provide a root README, .env.example with harmless values, ignored secret files, Docker
Compose for backend services, local auth and email capture, and scripts to bootstrap,
migrate, seed, reset only disposable local data, run, test and build. Include Windows
PowerShell and macOS instructions. Document physical-device access to a
development API, Android emulator routing, iOS simulator routing and HTTPS staging.
Pin production configuration to approved HTTPS hosts. No service-role key, model key
or signing secret may appear in a client bundle.
Service boundaries
Expose only the web and core API through the HTTPS gateway. Mobile and web use the same
versioned API. Relay streamed answers over server-sent events where supported and offer a
normal response fallback. Refresh wallets after committed changes using authenticated
subscriptions or a foreground refetch.
The core owns authorisation, customer records, reward rules, QR validation, programme
balances, campaign versions, approvals and entitlements. Only core commands can change
these records. Brighty owns model calls, conversations, prompts, knowledge retrieval, draft
suggestions and usage limits. The core validates suggestions before storing a campaign draft.
Require authenticated service identities and short-lived scoped context for internal calls.
Recheck user and business access at each tool boundary.
Keep one PostgreSQL instance initially. Give identity, business, loyalty, marketing, AI, analytics,
notifications and operations separate logical schemas, migrations and least-privilege roles. Keep
writes with the owning module. Brighty retrieves permitted aggregates through typed tools. Give
it no general access to customer records. Avoid circular calls between services.
Events and recovery
Write a versioned outbox event with the domain change. Include event ID, event type, schema
version, business ID, aggregate ID, UTC timestamp, correlation ID and a minimal payload.
Document membership.created, stamp.issued, reward.unlocked, reward.redeemed,
reward.expiring, customer.inactive, campaign.approved, campaign.completed,
business.quiet_hour, briefing.generated and consent.withdrawn.
Use at-least-once delivery with durable per-consumer deduplication. Claim jobs with expiring
leases. Retry transient errors with bounded exponential backoff and jitter. Quarantine exhausted
jobs, record attempts and provide audited replay. Recover abandoned jobs after worker crashes.
Never resend an ambiguous external delivery blindly. Avoid one model call per stamp. Aggregate
events first.
Independent deployment and tests
Create a Dockerfile for each deployable backend and web service. Provide Compose profiles,
health and readiness endpoints, graceful shutdown, request timeouts, rate limits, circuit
breakers, structured logs and alerts for queue age, failed jobs, latency and model spend. Run
affected-service CI plus contract checks when shared code changes. Keep staging and
production isolated.
Disable the AI service and verify checkout, redemption, wallet and previously approved
campaigns still work. Restart a worker after commit but before acknowledgement and prove
replay cannot duplicate a benefit. Test incompatible event versions, model timeouts, permission
revocation and database recovery. Document results.
Start without Kubernetes, Redis or a separate broker. Document when measured queue delay,
search load, tenant isolation needs or independent deployment frequency justify splitting
another service. Produce Mermaid system, deployment and checkout diagrams. Maintain
architecture, service boundary, database, API reference, event catalogue, deployment, security,
testing, scaling and cost documents in docs/.
4. Design and navigation
Use the approved sunrise and open-smile symbol when supplied. Preserve proportions,
leave half the symbol height as clear space, keep the tagline separate and use
symbol-only for compact placements. If approved artwork is absent, use a clearly
documented temporary local mark and flag the asset for replacement before release.
Supply platform-specific icon, adaptive icon, launch screen and notification icon assets.
Never crop logos from screenshots or use third-party marks.
Indigo #5145E5 for actions, midnight #101322 for text, mint #20D9A1 for positive accents
and snow #F7F8FC for backgrounds. White text on indigo and midnight text on mint. Use
Manrope 800 for headings, Manrope 600 for buttons and Inter 400 for text, with
licensed bundled fonts and system fallbacks. Start with 32/40 headings, 16/24 body and
buttons, 14/20 captions. Allow Finnish labels to wrap. Support font scaling, screen
readers, reduced motion, safe areas, OS back gestures, keyboards, high contrast, visible
focus, and comfortable touch targets on each platform. Verify small and large phone
layouts. Animate rays once over 200 ms. Use plain error text and a recovery action.
Build every visible interaction end to end. Include skeleton, empty, stale, offline, retry,
denied permission, validation, success and expired-session states. Hide unfinished
controls. Never display fabricated production metrics. Keep screens usable if the model
or notifications fail.
- Customer tabs: Home, Discover, Ask Brighty, Wallet, Profile. Provide saved venues,
current rewards, accessible QR display, notification inbox, language, privacy, data
export and deletion.
- Owner mobile: Today, Brighty, Customers, Marketing and More. Include results,
programme rules, inbox, staff invitations, locations, hours, public profile, notification
settings and approval history. Show active business and last sync on relevant screens.
- Staff: select assigned location, scan or enter a short-lived alternative code, preview
award, confirm, show result, scan next. Include recent permitted actions and report
issue.
- Web: equivalent owner workflows with tables and filters, responsive public listings and
a separately authorised support area. Role switching must never grant privileges.
- Translate UI, errors, dates, email, push, permissions and public content. Use
locale-aware euros, integer cents, UTC instants and Europe/Helsinki local business
dates. Test both daylight-saving changes. Keep HeyBrighty and Brighty unchanged.
5. Identity, data and API
Implement email one-time codes, verification, session refresh, logout, device removal,
invitation expiry, role revocation and account recovery. Use secure device storage and
secure web cookies with CSRF protection as appropriate. Start without social login. If
added, verify Apple's equivalent-login requirements. Allow guest browsing. Require an
authenticated account to join, use private rewards or save personal settings. Confirm
elevated actions with recent authentication. Provide MFA for privileged accounts.
Design and migrate real tables for users, businesses, locations, staff roles, invitations,
programmes and rule versions, memberships, visits, purchase references, ledger
entries, rewards, redemption events, scan tokens, consent history, device tokens, inbox
items, notification attempts, campaigns, immutable versions, audiences, approvals,
offers, metric snapshots, conversations, AI usage, feedback reports, public profile
versions, jobs, outbox, audit events and deletion requests. Add indexes, constraints and
per-tenant foreign keys. Define deletion, anonymisation and retention policies. Never
use global member lists across merchants.
Derive permissions from verified identity and current server-side membership. Deny by
default. Scope all queries, caches, jobs, AI retrieval, files and exports to the correct actor
and business. Enforce database row policies where accessible by clients. Prevent
bypass through direct table access. Staff can issue and redeem at assigned locations
only. Managers may review and draft. Owners approve, publish and manage their team.
Support access is narrow, time-limited and audited.
Publish versioned OpenAPI and generate typed clients. Implement equivalent routes for
all UI actions, at minimum:
- GET /v1/me, /v1/me/wallet, /v1/me/inbox, /v1/discover, /v1/public/locations/{slug}
- POST /v1/memberships, /v1/scan-tokens, /v1/scans/preview, /v1/stamps,
/v1/rewards/{id}/redeem
- GET /v1/businesses/{id}/today, /v1/businesses/{id}/metrics, /v1/campaigns/{id}/results
- POST /v1/chat, /v1/ai-reports, /v1/campaigns, /v1/campaigns/{id}/approve,
/v1/campaigns/{id}/cancel, /v1/profiles/{id}/publish
- PATCH /v1/me/preferences, POST /v1/devices, DELETE /v1/devices/{id}, POST
/v1/me/export, DELETE /v1/me
- Implement business, location, programme, team, consent and draft editing endpoints.
Document pagination, typed errors, validation, rate limits, idempotency, conflict handling
and request IDs. Exclude secrets and personal details from logs.
6. Checkout and reward correctness
A public shop code opens the venue page. It never credits a stamp. Joining creates one
membership per user and programme. Marketing consent is separate and optional. For
earning, generate an opaque random token bound to the business, membership,
intended action and short expiry. Store only its digest. Avoid personal details on QR
codes and in URLs. Regenerate expired codes. Staff preview then confirm a purchase
with an idempotency key and unique purchase reference. Prevent repeated callbacks
and duplicate taps.
In one transaction validate actor, location, rules, expiry, campaign window and limits.
Lock the membership and relevant campaign counters. Consume the token, append
ledger entries, update the balance, issue any threshold rewards and write outbox events
atomically. Return the original result on an identical retry. Reject a reused key with a
different payload. Test 9 of 10 plus double stamps gives exactly one reward and 1
remaining stamp. Keep reward terms and expiry fixed when issued.
Redeem using a fresh purpose-specific token. Only one concurrent request can
transition an available, unexpired reward to redeemed. Record corrections through
audited compensating entries. Reconcile balances against the ledger. Cache read-only
wallet state with its timestamp when offline. Never show a pending award as spendable
or confirm a redemption without the server.
7. Brighty and daily intelligence
Run a durable scheduled briefing once per local date and business at a configurable
time, initially 08:00 Helsinki. Use a unique job key, recover missed runs without duplicate
alerts and respect quiet hours. Compare yesterday with the prior four matching
weekdays only where data is sufficient. Show the period, source, sample size, location
and last successful sync. Keep distinct visits separate from stamps. Never calculate
revenue from stamp counts. Hide revenue, margins and product rankings without
reliable transaction data.
Implement allow-listed typed functions for visit_summary, inactive_count,
consented_audience_count, reward_status, search_locations, profile_gaps,
campaign_cost, campaign_results and create_draft. Keep calculations and authorisation
in backend code. No model-supplied SQL or arbitrary tool execution. Pass minimum
necessary aggregates, limit context and cost per business, redact identifiers and keep
private conversations separate. Explain third-party AI data flows and obtain necessary
permission before sharing personal data. Treat retrieved content as untrusted. Do not let
a model approve, dispatch, publish, mutate balances or change permissions.
Implement a real configurable LLM adapter, a deterministic test adapter and a
transparent no-key fallback with useful template briefings and guided queries. Never
describe a fallback as a live model. Require structured output with evidence IDs,
observation, proposed action, uncertainty and expiry. Check numbers and offer terms
against server facts. Decline unsupported questions or request missing data. Include
in-app reporting of inappropriate AI output, moderation handling and a visible feedback
state. Test both languages, unsupported claims, conflicting source data, injection
attempts in menus, tenant isolation, timeouts and cost limits.
Example with synthetic data only: “40 members haven’t visited for 30 days. 28 can
receive offers. Would you like a double-stamp draft for Tuesday?” Provide Why, Prepare
draft and Dismiss. After drafting say “Draft saved. Nothing sent.” A new business
without visits should receive a profile setup recommendation. Build a weekly summary
using the same evidence. Quiet-hour prompts compare equal elapsed periods, ignore
closures and stale imports, and apply cooldowns.
8. Campaigns, notifications and discovery
Build draft → reviewed → approved/scheduled → running → completed/cancelled states.
Store audience snapshot, version, offer terms, languages, budget, dates and approving
actor. Generate both languages from one structured offer. Require owner review and a
distinct explicit confirmation. Edits invalidate approval. Recheck permissions, consent,
frequency, quiet hours, expiry and device ownership at delivery. Never silently add
recipients. Enforce per-member and overall bonus limits transactionally. Cancel pending
jobs on withdrawal or cancellation. Keep earned rewards valid.
Persist an inbox message first. Configure Expo Notifications with real FCM and APNs
credentials using development builds and production profiles. Track provider tickets and
receipts, rotate tokens, remove invalid devices, scope tokens to the signed-in user and
stop delivery on logout. Distinguish device notification permission from promotional
consent. Support refusal without losing wallet access. Deep links must work from
foreground, background and cold launch after authorisation. No sensitive lock-screen
data. Retry transient errors with backoff and track ambiguous delivery states. Report
eligible, skipped, accepted, opened, visited and redeemed separately. Never equate
provider acceptance with a view or claim a campaign caused every return.
Build Finnish and English server-rendered venue pages, public menu and offer validity
dates, open-now filters including holidays and overnight hours, location or manual city,
price and distance filters. Provide Moments such as “Lunch under €15” and “Coffee
nearby”. Use optional foreground location only when requested. Ask Brighty should
show verified matches, link to sources and say when data is missing. Publish only
owner-approved versions. Add canonical URLs, hreflang, sitemap, robots rules,
matching LocalBusiness structured data and cache invalidation on withdrawal or expiry.
Keep private routes and member-only terms out of public content.
9. Delivery milestones and definition of done
1. Reproducible project setup, auth, role tests, migrations, seed data, real mobile shell
and CI.
2. Run a complete two-device customer and staff checkout, wallet refresh and
redemption.
3. Add owner onboarding, public discovery, bilingual search and profile publication.
4. Implement Brighty with evidence, live provider adapter, fallback, briefings and drafts.
5. Connect campaign approval, job processor, inbox, real device push and results.
6. Finish account lifecycle, monitoring, accessibility, privacy, QA and signed release
preparation.
After each milestone run formatting, lint, type checks, impacted tests and builds. Fix
failures and rerun. Create fictional Finnish test venues in two unrelated tenants with
owner, staff, manager and customer accounts in local/staging only. Use deterministic
clock fixtures covering 40 inactive members, 28 opted in and a 9/10 card. In production
prohibit test sign-in bypasses, mock notifications, debug menus and fake metrics.
Create automated unit tests, real PostgreSQL integration and concurrency tests, web
end-to-end tests, mobile flows with Maestro or equivalent on both platforms and
automated accessibility checks. Include fresh install, upgrade, session expiry, language
switch, camera denied, manual code, offline recovery, duplicate requests, simultaneous
redemption, tenant switching, revoked staff, edited approval, consent withdrawal after
scheduling, cancelled campaigns, stale forecasts, missing model, deep links, expired
offers, deletion and day-boundary cases. Test a clean clone and fresh migration. Run
available checks yourself.
Maintain docs/QA-MATRIX.md with PASS, FAIL, BLOCKED or NOT RUN, test name,
OS/device, build number, commit, evidence and issue. Include an end-to-end owner
story, no-visit onboarding and real iPhone and Android phone tests using staging.
Require physical checks for camera, push and deep links. No simulated test result
counts as physical verification. A build alone is insufficient.
10. Apple App Store and Google Play release
Check current official rules and SDK requirements on the actual build date. Record the
date and source links. Prepare both iOS and Android from the same commit, with
separate development, preview and production environments. Use a provisional
reverse-DNS identifier only for development. Confirm permanent owner-controlled iOS
bundle ID, Android application ID, verified domain, legal entity and app name availability
before registration. Configure version and monotonically increasing build numbers,
signing, production API, app links, universal links, association files, release icons, splash
and notification resources. Never invent domain ownership or store accounts.
- iOS: verify the current Xcode and SDK minimum, permissions, privacy manifests and
required-reason APIs for all dependencies, entitlements, APNs and signing. Prepare App
Store Connect metadata, App Privacy answers based on actual SDK behaviour, export
compliance questions and age rating. Build signed IPA when authorised and provisioned.
Use TestFlight before review.
- Android: verify current target API and library requirements, signing/upload keys,
runtime notification and camera permissions, adaptive and monochrome icons, Android
App Links, Play Data safety, content rating, app access and AI reporting requirements.
Build an installable internal APK and signed production AAB when provisioned. Test via
internal testing and any required closed track. Check account-specific production
access in Play Console. Document first-upload steps.
- Both: allow in-app account deletion and provide a functional public deletion request
URL with identity verification. Handle sole-owner transfer or business closure explicitly.
Revoke sessions and tokens, delete or anonymise data through monitored jobs and
explain lawful retention exceptions. Provide privacy, support and terms pages in both
languages with real contact details before submission. Document location, camera, AI
disclosures, marketing consent and provider data flows. Never invent legal details. Route
unanswered compliance questions to the owner.
- Produce docs/RELEASE.md with exact tested setup and build commands, expo-doctor
results, configuration matrix, signing steps, review credentials handoff, reproducible QR
demonstration, resettable review environment, screenshots from real builds, Finnish and
English listing drafts, staged rollout and rollback instructions. Keep credentials out of Git.
Separate build, upload, review and public release. No automatic production submission.
Official release references
- https://docs.expo.dev/build/introduction/
- https://docs.expo.dev/submit/introduction/
- https://docs.expo.dev/push-notifications/push-notifications-setup/
- https://developer.apple.com/app-store/review/guidelines/
- https://developer.apple.com/news/upcoming-requirements/
- https://developer.apple.com/support/offering-account-deletion-in-your-app/
- https://developer.android.com/google/play/requirements/target-sdk
- https://support.google.com/googleplay/android-developer/answer/13327111
- https://support.google.com/googleplay/android-developer/answer/14151465
11. Handoff
Provide a concise final report with the actual working features, changed paths, local
commands, staging and device evidence, release artifact paths and checksums if built,
failing or blocked tests, security and privacy decisions, third-party costs needing
approval and the smallest remaining owner actions. Keep a reproducible backup/restore
test and deployment rollback procedure. Do not claim production readiness, compliance,
approval or deployment without evidence. If access is missing, complete everything
else, identify the exact missing credential or external dependency and provide a safe
continuation command. Begin now with repository inspection and the first working
vertical slice.
