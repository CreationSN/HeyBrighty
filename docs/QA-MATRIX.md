# Local QA matrix

Verified against the local Compose services during this implementation session. These checks do not replace physical-device, staging or production testing.

The historical device connection failure could not be reproduced on a physical handset, so a handset-level root cause is not claimed. The previous local URL used a host Ethernet address, while the phone should use the host's active Wi-Fi LAN address. Both APIs respond over Wi-Fi; `.env.local` now targets that interface. The physical phone must still be on the same LAN for end-to-end confirmation.

The Expo Go bundling failure was caused by Metro not watching the shared `apps` workspace, where `apps/theme.json` is imported from the mobile app. `apps/mobile/metro.config.js` now adds that workspace to Metro's watch folders. The running Metro server reported `packager-status:running`, and its Android entry bundle returned HTTP 200. This verifies bundling, not physical-device connectivity.

| Check | Result | Evidence |
|---|---|---|
| Compose configuration including `demo` profile | PASS | `docker compose --profile demo config` |
| Primary PostgreSQL/API health | PASS | `GET http://127.0.0.1:8000/health` returned connected |
| Isolated demo PostgreSQL/API health | PASS | `GET http://127.0.0.1:8001/health` returned connected |
| Legacy demo cafés removed from primary DB | PASS | Exact-name/slug query returned 0 rows |
| Primary API demo-login guard | PASS | `POST /v1/demo/session` returned 404 without `DEMO_MODE=1` |
| Demo seed repeatability | PASS | Executed seed twice; fixed IDs/upserts prevented duplicates |
| Demo dataset quantities | PASS | 20 businesses, 100 customers, 20 owners/programs, 40 offers, 500 visits, 500 ledger entries, 30 notifications, 20 conversations, 15 campaigns, 20 SEO reports and 100 reviews |
| Demo loyalty accounting | PASS | 0 memberships had stamp balances different from issued ledger totals |
| Demo customer APIs | PASS | Session, `/v1/me`, 20-item discovery, public location, wallet and transactions returned data |
| Demo business APIs | PASS | Session, linked business, metrics, programs, campaigns and daily brief returned data |
| Core backend integration suite | PASS | `node --test tests/discovery.test.mjs tests/auth.test.mjs tests/business.test.mjs` — 8/8 |
| Isolated demo API tests | PASS | `node --test tests/demo.test.mjs` — 3/3 |
| Combined backend + demo tests | PASS | All four test files — 11/11 |
| Mobile TypeScript | PASS | `npm run check -w mobile` |
| Expo Go Metro / Android bundle | PASS | Metro status `packager-status:running`; Android entry bundle returned HTTP 200 |
| Expo Android/iOS exports | PASS | `npx expo export --platform android` and `npx expo export --platform ios` |
| Web production build | PASS | `npm run build -w web` |
| Real café data in primary database | BLOCKED | No verified real café/location exists in primary DB after removing demo records |
| Physical Android/iOS / Expo Go flow | NOT RUN | No physical-device test performed |
| APK/AAB release build | NOT RUN | No build artifact available |
| Production HTTPS and third-party integrations | BLOCKED | No production host or provider credentials configured |

The local demo API test can be run after starting the opt-in profile:

```powershell
docker compose --profile demo up -d --build demo-db demo-api
node --test tests/demo.test.mjs
```

The demo API is strictly test data and must never be presented as live customer discovery. See [STATUS.md](./STATUS.md) for the completion matrix and remaining blockers.
