# Secret Santa

A small family Secret Santa site: one admin sets up groups and runs the draw, and everyone else gets a private link. What it does: [planning/scope.md](planning/scope.md). How it looks: [planning/design.md](planning/design.md).

## Run it locally

Needs Node 22 or newer. No Postgres install.

```bash
npm install
npm run dev:local
```

This starts a local Postgres (PGlite), applies migrations, adds a demo group of made-up people, and runs the app at http://localhost:3000. The first run writes `.env.local`. The local admin passphrase is `candycane`.

Open http://localhost:3000/admin, pick the demo group, and use **Copy link** to try a member page.

## Checks

```bash
npm test            # draw rules, and the services against in-memory Postgres
npm run lint
npm run typecheck
npm run build
```

## Verify

```bash
npm run verify
```

Builds the app, starts it against a fresh in-memory database with throwaway settings, and walks the admin and member flows in a real browser. It fails if any step fails, or if an admin page or server log reveals who drew whom. It writes screenshots (1280 and 390 wide) and two videos, `admin-flow.webm` and `member-flow.webm`, to `evidence/` (gitignored).

It uses Chrome at `/usr/bin/google-chrome` (or `CHROME_PATH`). Without it, run `npx playwright install chromium`. Recording also needs `npx playwright install ffmpeg` once. `VERIFY_SKIP_BUILD=1` reuses the last build.

## How it behaves

- **Opened** means the member pressed the wax seal at least once. Just visiting the link, before or after the draw, doesn't count. The name isn't sent to the browser until the seal is pressed.
- Once anyone has opened, the draw can't be reset. A new link doesn't undo this.
- After the draw, people, spouses and exclusions are fixed. Names can still be corrected, links replaced and group details edited. Resetting (while allowed) unlocks everything.
- The admin pages never show pairings. The admin does hold every member link, so this relies on the admin not opening other people's links. Doing so marks that person **Opened**. Anyone with direct database access can also see the pairs.

## Deploy (Railway)

- Variables: `DATABASE_URL`, `SESSION_SECRET` (`openssl rand -hex 32`), `HOST_PASSPHRASE`, `SITE_URL` (the public address, used in member links). See [.env.example](.env.example).
- Pre-deploy command: `node scripts/migrate.mjs && node scripts/seed.mjs`. The seed does nothing unless `SEED_DEMO=1`, so don't set that in production.
- Health check path: `/api/health`.
- Link previews: when a shop blocks the server, the link is sent to [Jina Reader](https://r.jina.ai), a third party. After preview fetching changes, run `node scripts/backfill-previews.mjs` once by hand to fill in missing, bot-check, and title-only (no image) previews. `LINK_PREVIEWS=off` turns off all preview requests.
