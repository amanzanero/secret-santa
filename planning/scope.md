# Secret Santa: v1 scope

Signed off by Andrew on 2026-11-27.

## Who uses it
- **Admin**: Andrew, the only admin. He also plays.
- **Players**: family members.

## Admin
Passphrase login, same approach as `thanksgiving-rsvp` (shared passphrase plus signed session cookie). The admin can:
- Create several groups and run them at the same time.
- Set each group's name, budget limit, and exchange date.
- Add, edit, or remove members (name, optional spouse in the same group).
- Add manual exclusions ("A can't draw B").
- Run the draw, and reset it only if no member has opened their link yet.
- Copy each member's private link, or regenerate a leaked one.
- See whether each member has opened their link and filled in a wishlist.
- **Never** see who drew whom, because the admin also plays.

## Members
- Each person belongs to exactly one group.
- Each person gets one private link. No login.
- The link shows: who they drew, that person's wishlist, the budget, and the date.
- They can edit their own wishlist: a short list of items, each with an optional link and note.

## Draw rules
- Nobody draws themselves.
- Spouses can't draw each other, in either direction.
- Manual exclusions are respected.
- If no valid draw exists, the admin gets a clear error and nothing is saved.
- Once saved, a draw is fixed (reset only allowed before anyone opens their link).

## Out of scope
- User accounts
- More than one admin
- Membership in more than one group
- Sending email or texts from the site (the admin shares links himself)
- Anonymous giver/receiver chat
- Gift tracking
- Carrying exclusions over from previous years
- Native app

## Stack
Match `amanzanero/thanksgiving-rsvp`: Next.js App Router, TypeScript strict, Drizzle with Postgres (PGlite locally), Tailwind v4, Vitest, ESLint, npm, hosted on Railway.
