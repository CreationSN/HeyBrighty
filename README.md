# HeyBrighty

Local development setup for the HeyBrighty customer and business platform. Requires Node.js, npm and Docker Desktop with Linux containers. The demo profile contains fictional records and is isolated from the primary database. Never present demo results as live businesses.

```sh
npm ci
docker compose up -d --build
docker compose ps
node --test tests/discovery.test.mjs
npm run check -w mobile
npm run build -w web
npm run dev -w web
```

Open http://localhost:3000. API documentation is at http://127.0.0.1:8000/docs. Mailpit is at http://127.0.0.1:8026. No mail is sent outside the local environment.

See [the implementation report](docs/IMPLEMENTATION.md) for existing database upgrades and acceptance results.

## Expo Go on a physical device

Expo Go uses the LAN IPv4 advertised by Metro on port 8083. For fallback configuration copy `.env.example` to `apps/mobile/.env.local`. Set `EXPO_PUBLIC_API_URL_DEV` to `http://<PC-LAN-IP>:8000` and, for demo access, `EXPO_PUBLIC_DEMO_API_URL` to `http://<PC-LAN-IP>:8001`. Find the PC's LAN IPv4 with `ipconfig`; connect the phone and PC to the same network and allow ports 8000/8001 through the development firewall.

Start the services:

```powershell
docker compose up -d --build
docker compose --profile demo up -d --build demo-db demo-api
npm start -w mobile
```

Scan the Metro QR code with Expo Go. The primary API uses PostgreSQL and does not contain seeded demo cafés. The separate demo endpoint offers customer, owner, employee and admin access only on the opt-in demo API. Never put secrets in `EXPO_PUBLIC_*` variables.

## API connectivity

- Development: `EXPO_PUBLIC_API_URL_DEV` and (optional) `EXPO_PUBLIC_DEMO_API_URL` use LAN HTTP.
- Production and preview native builds require `EXPO_PUBLIC_API_URL_PRODUCTION` to be an HTTPS URL. `apps/mobile/app.config.js` disables Android cleartext and removes local HTTP exceptions outside development.
- Android declares Internet and network-state permissions.
- No production API host is currently configured. Do not build a release until the HTTPS URL and supporting services are provisioned.

## Native build instructions

After configuring an EAS project (`eas init`), signing credentials, and an HTTPS `EXPO_PUBLIC_API_URL_PRODUCTION` in the EAS production environment:

```powershell
cd apps/mobile
npx eas-cli build --platform android --profile production
npx eas-cli build --platform ios --profile production
```

For an internal Android development-client build, use `npx eas-cli build --platform android --profile development`. This workspace has not produced an APK/AAB; Expo Go JS exports are not installable native release builds. iOS signing and distribution require Apple Developer credentials.

## Isolated demo

`docker compose --profile demo up -d --build demo-db demo-api` creates a separate PostgreSQL volume (`demo_data`) and API on port `8001`; the seed is applied only on the first creation of that demo volume. Run `node --test tests/demo.test.mjs` to verify its API. To safely reset the demo database, run `.\scripts\reset-demo.ps1 -ConfirmReset`. The script validates the Compose labels and removes only `heybrighty-dev_demo_data`; it never removes the primary `data` volume.

Use `docker compose down` to stop services without deleting data. PostgreSQL runs migrations from `db/init.sql` only on a fresh volume; apply numbered migrations to existing databases once using `psql` and track their applied state operationally. Do not deploy this development Compose configuration.

See [status](docs/STATUS.md) and [QA](docs/QA-MATRIX.md).

## API image

The Publish core API workflow tests the image on main before pushing to GitHub Container Registry. Use `docker pull ghcr.io/creationsn/heybrighty/core-api:latest` or replace latest with the full published commit SHA. Private packages require registry access. Supply DATABASE_URL at runtime. The image contains no database or sample records.
