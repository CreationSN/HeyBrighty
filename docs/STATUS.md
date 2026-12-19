# HeyBrighty implementation status

## Current result

HeyBrighty is **not complete and is not production-ready**. The project is no longer limited to the old two-café directory: it has a working FastAPI/PostgreSQL foundation, an Expo mobile startup/auth/dashboard flow, tenant-scoped business and loyalty endpoints, and an isolated repeatable demo environment. Some integrations are prototypes or unavailable, and no physical-device or production deployment verification has been performed.

## Delivered and locally verified

- Audit found the mobile startup was routed directly to directory content, without a session/onboarding/role-aware route. The two visible Kuopio entries were exact demo accounts in the primary database, not evidence that an APK was merely outdated.
- The old development URL targeted a host Ethernet address while the phone should use the host's active Wi-Fi LAN address. Both APIs respond through the active Wi-Fi interface; the ignored `.env.local` now uses those endpoints. This is a plausible cause of physical-phone failures, but it has not been confirmed on a handset. Android cleartext is now development-only.
- Expo Router startup, onboarding, passwordless email-code authentication, secure token storage, session restoration and customer/business navigation.
- Finnish/English strings for the implemented mobile flows; discovery loading, errors, offline cache and retry states.
- API-backed discovery, business locations/hours, loyalty wallet, QR earn/redeem workflow, business metrics/programs/campaign drafts, Brighty template responses, SEO reports, notifications and privacy endpoints.
- PostgreSQL migrations `001.sql`–`010.sql`; the offers and reviews tables are added by `009.sql`.
- An opt-in Compose demo profile with its own PostgreSQL volume and API port `8001`. The primary database is not seeded with the demo businesses.
- Repeatable Finnish/English seed data: 20 businesses, 100 customers, 20 owners, 20 loyalty programs, 40 active offers, 100 memberships, 500 visits and 500 matching stamp-ledger entries, 30 inbox notifications, 20 AI conversations, 15 campaigns, 20 SEO reports and 100 reviews.
- Demo customer and business sessions are only enabled when `DEMO_MODE=1`; the primary API returns 404 for that endpoint.
- Removed the exact legacy `Lumi (Demo)` and `Säde (Demo)` accounts from the primary database. The current primary discovery query returns zero listings; discovery of real café data is therefore **not verified**.
- Fixed the Expo Go bundling failure: Metro was not watching the shared `apps` workspace containing `apps/theme.json`; `apps/mobile/metro.config.js` now adds it to `watchFolders`. The Android bundle now compiles through Metro.
- Local backend integration tests: **11/11 passed** (8 core API tests and 3 isolated-demo API tests).
- Mobile TypeScript check, Expo Android/iOS exports and web production build passed.
- Both primary and demo API health checks reported PostgreSQL connected. Customer demo discovery returned 20 listings and its wallet loaded; the business demo showed its linked business, metrics, loyalty program, campaign and daily brief.
- Demo seed was executed twice; row counts remained stable and all membership balances matched the sum of stamp ledger entries.

## Feature completion matrix

| Area | Status |
|---|---|
| Startup, navigation, customer/business account flows | Implemented foundation; no native-device verification |
| Passwordless email authentication, session refresh/revocation | Implemented locally; production email/Supabase Auth not configured |
| Roles, tenant checks, staff, business locations | API foundation implemented; continue security and cross-tenant testing |
| Customer discovery, wallet, QR stamps and reward redemption | API/mobile integration implemented against local PostgreSQL |
| Offers and reviews | Database schema and demo records exist; complete user-facing API/management flows remain |
| Campaign authoring and approval | Draft/approval foundation; no external message delivery or scheduler |
| Brighty and SEO | Evidence-backed deterministic templates; no live AI model/service |
| Notifications | Inbox API and database; no Expo/FCM/APNs push delivery |
| Demo environment | Isolated, opt-in and seeded; demo session endpoint and local APIs verified |
| Payments, subscriptions, social sign-in, MFA | Not implemented/configured |
| GDPR export/deletion | API request foundation; no deployed erasure worker or retention workflow |
| Android/iOS builds and physical-device tests | Not verified; no APK/AAB or device test result is available |
| Production hosting and HTTPS | Not configured; release builds intentionally require an HTTPS API URL |

## Remaining blockers

1. Provide and verify real, publishable café/business records. No verified real café was found in the primary database after removing the demo listings; do not treat demo records as live data.
2. Provide an HTTPS production API host, production database, email provider, and deployment secrets.
3. Configure social identity providers, MFA, push delivery, campaign delivery/scheduling, a real AI provider, subscriptions/payments if required, and a deletion worker.
4. Run Android/iOS Expo Go or native builds on physical devices and validate real café discovery, search, authentication and API recovery on-device.
5. Continue endpoint-level security, rate-limit, tenant-isolation, privacy and accessibility testing before release.

See [QA-MATRIX.md](./QA-MATRIX.md), [API.md](./API.md), and the root README for local setup and test commands.
