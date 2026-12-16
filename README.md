# HeyBrighty

Local Kuopio pilot. The directory uses fictional businesses. Run from App with Node 24.19.0, npm and Docker Desktop using Linux containers. The commands work in PowerShell and macOS Terminal. Use npm.cmd on Windows if script execution is restricted.

```sh
npm ci
docker compose up -d --build
docker compose ps
node --test tests/discovery.test.mjs
npm run check -w mobile
npm run build -w web
npm run dev -w web
```

Open http://localhost:3000 and try Lumi in both languages. API documentation is at http://127.0.0.1:8000/docs. Mailpit is at http://127.0.0.1:8025. No mail is sent by the directory.

In another terminal run `npm start -w mobile` with a matching development client. Android emulator uses 10.0.2.2 and iOS Simulator uses localhost. For a USB Android device use `adb reverse tcp:8000 tcp:8000` and set EXPO_PUBLIC_API_URL=http://127.0.0.1:8000 in apps/mobile/.env.local. For a physical iPhone use a trusted development HTTPS endpoint. Restart Metro after changes. Never place secrets in EXPO_PUBLIC variables. Identifiers are provisional.

Use `docker compose down` to stop without deleting data. PostgreSQL runs db/init.sql on first creation only. Credentials and fixtures are strictly local. The API can read the published directory view only. Do not deploy this Compose configuration.

See [status](docs/STATUS.md) and [QA](docs/QA-MATRIX.md).

## API image

The Publish core API workflow tests the image on main before pushing to GitHub Container Registry. Use `docker pull ghcr.io/creationsn/heybrighty/core-api:latest` or replace latest with the full published commit SHA. Private packages require registry access. Supply DATABASE_URL at runtime. The image contains no database or sample records.
