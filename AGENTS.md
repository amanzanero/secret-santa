# Secret Santa

A small family Secret Santa site (Next.js, Drizzle, Postgres). What it does: `planning/scope.md`. Look: `planning/design.md`.

## Commands

```bash
npm run dev:local   # local Postgres (PGlite), migrations, demo seed, dev server on :3000
npm test            # draw rules, and services against in-memory Postgres with real migrations
npm run typecheck
npm run lint
npm run build
npm run verify      # browser walkthrough; rewrites evidence/ (gitignored)
```

## Rules that must not break

- The admin never sees who drew whom: not in pages, action responses, logs or seed output. Andrew plays too.
- Only `src/server/member.ts` reads the `assignments` table, and only the member route (`src/app/m/[token]`) calls it. `src/server/admin.ts` only inserts and deletes. `runDraw` returns nothing, and it swallows insert errors because database error messages include the values.
- The match is sent only when the seal is pressed (`revealMatch`), which also marks the member opened. Don't put it in the page's first render.
- Draw, reset, reveal and member changes lock the group row first (`lockGroup`).
- Manual exclusions are one way. Spouses are blocked both ways.
- The browser never talks to the database. `src/db/index.ts` is server-only.
- Demo data and screenshots use made-up names only.

## Code layout

- `src/lib/draw.ts`: the draw, a pure function.
- `src/server/`: business logic (`admin.ts`, `member.ts`). Tests in `*.test.ts`.
- `src/app/admin`, `src/app/m/[token]`: pages and server actions. Components in `src/components/`.
- Schema: `src/db/schema.ts`. After changing it, run `npm run db:generate` and commit `drizzle/`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
