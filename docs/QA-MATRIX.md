# Local QA — Windows, development build, uncommitted changes over 9307234

| Check | Result | Evidence |
|---|---|---|
| PostgreSQL and API | PASS | 3/3 tests in tests/discovery.test.mjs |
| DB role | PASS | tests/permissions.sql completed SET and DO |
| Web | PASS | Next production build and HTTP 200 with matching Lumi descriptions in both languages |
| Mobile | PASS | TypeScript and Android/iOS exports in apps/mobile/dist/metadata.json |
| Native device flows | NOT RUN | No installed device builds |
| GitHub Actions | NOT RUN | Local changes only |
| Dependency audit | FAIL | Three moderate findings through Expo fingerprint and minimatch |
