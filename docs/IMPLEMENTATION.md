# HeyBrighty implementation review · 19 December 2026

Local pilot only. This report supersedes earlier test counts. The existing Expo, FastAPI and PostgreSQL project was updated in place. The web directory was inspected but was not rebuilt.

## What changed

- Two Metro instances advertised separate ports. Stopped 8081, kept 8083 and made it the npm default. Mobile uses Metro’s LAN IPv4 first. Staging and release require HTTPS. Demo profile, export and deletion requests previously defaulted to primary.
- Access tokens previously doubled as refresh credentials and failed after expiry. Migration 011 adds a unique refresh digest and deadline. New sessions use 15-minute access tokens and one-use rotating refresh tokens in SecureStore. Sign in again after upgrading. Existing server sessions retain their original expiry.
- Demo coordinates clustered around Helsinki. Corrected the five cities, replaced Oulu with Espoo and added employee and admin fixtures. Preserved the larger existing 100-customer, 40-offer and 500-visit dataset. Primary offer grants were missing. Legacy directory and platform-role write grants were too broad.
- Brighty queried a retired directory. It now matches published locations, active offers and the caller’s stamp balances using rules. It does not use a live language model.
- Mobile changes include five customer tabs, location permission and search, details, membership enrollment, QR display, ledger, unsubscribe, profile export, pilot terms, dark palette, staff scanning, owner tools, campaign approval and an admin event count. These controls have build verification only.

## Files and API

Changed compose.yaml, db/{dev,demo,init,local-offer-access}.sql, db/migrations/011.sql, services/core-api/main.py, apps/mobile/app/*.tsx, apps/mobile/lib/{api,session,i18n,theme}.*, mobile package/app/EAS configs, package-lock.json, .env.example, README, .github/workflows/check.yml and tests/{auth,business,demo,mobile}.test.mjs.

See http://127.0.0.1:8000/docs for live schemas. POST /v1/auth/verify requires accepted_policy pilot-1 for new users. POST /v1/auth/refresh takes the refresh bearer. GET /v1/me returns is_admin. GET /v1/public/offers and GET /v1/public/locations/{slug} expose current offers. POST /v1/businesses/{business_id}/offers requires owner confirmation. POST /v1/campaigns/{campaign_id}/approve requires confirm and version. POST /v1/chat returns evidence. POST /v1/demo/session is enabled only with both demo settings.

## Local verification and startup

From App on a trusted LAN, with Docker Desktop and Node installed, run in PowerShell

```powershell
npm.cmd ci
docker compose --profile demo up -d --build --wait
node --test --test-concurrency=1 tests/*.test.mjs
npm.cmd run check -w mobile
npm.cmd start -w mobile
```

For existing local volumes at schema 010, before testing run

```powershell
foreach ($service in 'db','demo-db') {
  docker compose --profile demo exec -T $service psql -U postgres -v ON_ERROR_STOP=1 -f /migrations/011.sql
  Get-Content db/local-offer-access.sql | docker compose --profile demo exec -T $service psql -U postgres -v ON_ERROR_STOP=1
}
```

This workspace is already upgraded. Open Expo Go on the same Wi-Fi, then use Explore demo for customer or owner, or the employee/admin demo buttons. Guest uses the primary directory. Use Mailpit at http://127.0.0.1:8026 for local OTP. Fresh demo volumes seed automatically. Only use scripts/reset-demo.ps1 -ConfirmReset if intentionally discarding the isolated demo volume. Never load demo.sql on primary.

Passed 11 integration tests including OTP, rotation and replay, tenant access, approval, earning, redemption, discovery, chat and demo roles. Passed 3 separate mobile client tests using mocked storage and transport. Both database permission checks passed. Fresh temporary PostgreSQL ran init and demo twice (one schema initialization, two seed runs) with 20 businesses, 40 offers and 500 visits. LAN checks returned 0 primary and 20 demo locations. TypeScript, Android and iOS Metro bundles and both Expo exports passed. Exports used a non-live HTTPS test URL. Initial npm audit found 7 moderate, zero high or critical findings before new Expo dependencies. No complete security clearance.

## Native builds and deployment gates

From apps/mobile configure EAS project, signing credentials and the actual EXPO_PUBLIC_API_URL_STAGING and EXPO_PUBLIC_API_URL_PRODUCTION in the corresponding EAS environments. Run npx eas-cli build --profile staging --platform android for internal APK, or --profile production --platform android for store AAB. Run npx eas-cli build --profile production --platform ios with Apple signing. For device development use profile development and npx expo start --dev-client --lan --port 8083 after stopping Expo Go Metro.

Before deploying, back up PostgreSQL, apply reviewed numbered schema changes with a migration role, provision restricted runtime grants and inject DATABASE_URL and mail settings from server secrets. Build services/core-api/Dockerfile, run behind HTTPS with explicit CORS origins, omit demo flags and fixtures, check /health and run staging smoke tests. Never deploy local Compose credentials. Keep the prior image and database backup for rollback.

## Open acceptance items

No handset, simulator, native binary, accessibility walkthrough or complete screen E2E run. No verified real cafés. Google/Apple sign-in, external mail delivery, live AI, consent-based ranking, independent points accounting, coupon redemption, business verification, billing, campaign delivery and remote push remain incomplete. Native notification dependency and plugin alone do not deliver push. Pilot policy copy needs review. Account deletion requests are not verified through final erasure. No production deployment or full dependency/container audit. Do not release yet.
