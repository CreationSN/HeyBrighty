# HeyBrighty API

The FastAPI core API is the source of truth for identity and business permissions. Interactive API documentation is served at `/docs`; the generated OpenAPI document is at `/openapi.json`.

## Local access

- API base URL: `http://127.0.0.1:8000`
- Physical-device development URL: `http://<development-computer-LAN-IP>:8000`
- Health: `GET /health` checks both the API process and PostgreSQL. Database failure returns HTTP 503.
- Mailpit: `http://127.0.0.1:8026`
- Isolated demo API: `http://127.0.0.1:8001`; start it with `docker compose --profile demo up -d --build demo-db demo-api`.
- Production must use `EXPO_PUBLIC_API_URL_PRODUCTION` with an approved HTTPS host. No production service is provisioned.

Authenticated routes use an opaque bearer token:

```http
Authorization: Bearer <access_token>
```

Tokens expire after 30 days. `POST /v1/auth/refresh` rotates the existing session token. Codes expire after 10 minutes, are one-time use, and are limited to five requests per email per hour and five verification attempts per code.

## Endpoint coverage

| Module | Endpoints | Access |
|---|---|---|
| Health and discovery | `GET /health`, `GET /v1/discover`, `GET /v1/public/locations/{slug}`, `GET /v1/public/programs/{program_id}` | Public; discovery returns published database businesses only |
| Authentication | `POST /v1/auth/codes`, `/register`, `/login`, `/recovery`, `/verify`, `/refresh`, `/logout` | Code request/verification public; session operations bearer |
| Account and privacy | `GET /v1/me`, `PATCH /v1/me/profile`, `/v1/me/preferences`, `POST/GET /v1/me/consents`, `POST /v1/me/export`, `DELETE /v1/me` | Bearer; deletion requires recent authentication and email confirmation |
| Sessions and devices | `GET /v1/sessions`, `DELETE /v1/sessions/{session_id}`, `POST /v1/devices`, `DELETE /v1/devices/{device_id}` | Bearer; caller-owned resources only |
| Business and locations | `POST/GET /v1/businesses`, `GET/PATCH /v1/businesses/{business_id}`, `POST/GET /v1/businesses/{business_id}/locations`, `PATCH /v1/businesses/{business_id}/locations/{location_id}`, `GET/PUT /v1/businesses/{business_id}/locations/{location_id}/hours`, `POST /v1/businesses/{business_id}/transfer-ownership` | Tenant-scoped; owner/manager access as applicable |
| Staff | `GET /v1/businesses/{business_id}/team`, invitation create/list/resend/revoke, `POST /v1/invitations/accept`, team role update/revoke | Role and tenant checks on every request |
| Loyalty | Business program create/list/update, `POST /v1/memberships`, `GET /v1/me/wallet`, `GET /v1/me/wallet/transactions`, `POST /v1/scan-tokens`, `POST /v1/scans/preview`, `POST /v1/stamps`, `POST /v1/rewards/{reward_id}/redeem` | Bearer; scoped location roles, short-lived single-use QR tokens, idempotency keys for earn/redeem |
| Campaigns | `POST /v1/campaigns`, business campaign list, campaign get/edit/approve/cancel/results | Owner/manager; approval is explicit and snapshots consented audiences |
| Analytics and AI | Business metrics/SEO/today, `POST /v1/ai-reports`, `POST /v1/chat`, `GET /v1/conversations/{conversation_id}`, `POST /v1/ai-feedback` | Business tenant or conversation owner |
| Notifications | `GET /v1/me/inbox`, `POST /v1/me/inbox/{item_id}/read` | Bearer; own inbox only |
| Administration | `GET /v1/admin/health`, `/v1/admin/audit`, `/v1/admin/operations` | Explicitly provisioned support/admin platform role |
| Isolated demo access | `POST /v1/demo/session` with `{ "role": "customer" }` or `{ "role": "business" }` | Demo API only; returns 404 unless `DEMO_MODE=1` |

Discovery accepts `lang=fi|en`, `q`, `city`, `category`, `price_min`, `price_max`, `latitude`, `longitude`, `radius_km`, and `open_now`. Only published businesses and locations stored in PostgreSQL are returned. No sample cafés are seeded or used as fallback data.

Migration `009.sql` adds the offers and customer review storage used by the isolated demo seed. Those records do not imply that offer/review management APIs or live services have been implemented.

Business access is checked against active database memberships on every request. IDs and roles supplied by a client do not grant access. Staff cannot edit business or location settings. Ownership transfer requires a current owner and an active manager in that same business.

## Implemented boundaries and external dependencies

- Local email verification uses Mailpit. Production email delivery and Supabase Auth are not configured.
- Brighty responses and daily reports use deterministic, evidence-backed templates (`provider: "template"`); no model provider or independent AI service is configured.
- Device tokens and inbox notifications are stored, but Expo/FCM/APNs push delivery is not configured.
- Campaign drafts, consent-filtered audience snapshots, approval history and results endpoints are implemented. Approval does **not** dispatch messages; campaign delivery, scheduling workers and delivery analytics are not configured.
- Account deletion is queued and anonymizes the account/session/device state. No background erasure worker or retention/legal-hold workflow is deployed.
- Admin routes require manually provisioned platform roles; there is no public role-grant endpoint.
- The database export includes profile, consent, device metadata, memberships, rewards, stamp ledger, business roles, inbox and Brighty conversation data.

No production HTTPS endpoint, production deployment, email provider, model provider, push-delivery credentials or physical-device test run is available. The Android/iOS development API URL is LAN HTTP only; production configuration must remain unset until a real HTTPS host is deployed.

## Errors

FastAPI returns typed HTTP status codes with a `detail` message. Common responses:

- `401`: missing, expired, revoked or invalid session/code
- `403`: role or recent-authentication restriction
- `404`: resource is not available in the caller's tenant
- `409`: duplicate invitation, invalid state transition or business constraint
- `410`: expired or already-used invitation/token
- `422`: invalid input
- `429`: email-code request limit reached
- `503`: PostgreSQL health failure or local email delivery failure

Run API integration tests from the project root:

```powershell
node --test tests/discovery.test.mjs tests/auth.test.mjs tests/business.test.mjs
```

After starting the demo Compose profile, verify its isolated routes with:

```powershell
node --test tests/demo.test.mjs
```
