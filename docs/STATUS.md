# HeyBrighty setup — milestone 1 in progress

Local work over 9307234. See README for startup and QA-MATRIX.md for evidence. The supplied brief is extracted in HeyBrighty-Codex-Prompt.md.

Installed npm workspaces, Expo Router with development client, Next.js and Docker development services. Directory search is available in Finnish and English with two fictional venues and an unpublished control. System fonts and provisional IDs are temporary.

Verified docker compose up -d --build via docker compose ps, node --test tests/discovery.test.mjs, Get-Content tests/permissions.sql | docker compose exec -T db psql -U postgres -v ON_ERROR_STOP=1, npm run check -w mobile, npm run build -w web and from apps/mobile, npx expo export --platform android --platform ios --max-workers 2. Local production preview on 127.0.0.1:3000. No native installation or release.

npm audit --omit=dev reported three moderate findings tied to minimatch via @expo/fingerprint. Avoid forced Expo downgrade. Review compatible updates before release.

Next implement local email codes with Mailpit, session lifecycle, tenant roles and revocation tests. Then checkout, wallet, publishing, independent Brighty, worker and scheduler, campaigns, QA and store preparation. No remote deployment.
