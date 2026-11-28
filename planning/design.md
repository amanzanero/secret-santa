# Secret Santa: design direction

Signed off by Andrew on 2026-11-27. Updated after the Figma review on 2026-11-27.

## Source of truth
The [v1 designs](https://www.figma.com/design/VHpp8YKuNGorKFYOA70DRF/Secret-Santa?node-id=8-2) page in Figma.

**Primary spec:** the batch-1 Desktop and Mobile 01–06 frames, plus the 16 components on that page.

Desktop (1280 wide):
- `12:48` 01 Admin login
- `12:86` 02 Admin dashboard
- `12:149` 03 Group detail
- `12:436` 04 Draw error
- `12:650` 05a Member page, sealed
- `12:686` 05b Member page, revealed
- `12:802` 06 Invalid link

Mobile (390 wide), same six screens: `12:833`, `12:871`, `12:934`, `12:1221`, `12:1435`, `12:1471`, `12:1589`.

Components:
- `8:41` Snow paper background
- `8:61` Button
- `8:104` Input
- `8:109` Card
- `8:118` Status pill
- `8:119` Stitched divider
- `9:15` Wishlist item
- `9:34` Gift tag
- `9:35` Drawn stamp
- `9:38` Wax seal
- `9:66` Sealed envelope
- `11:28` Header
- `11:69` Member row
- `11:70` Exclusion row
- `11:98` Group card
- `11:128` Draw panel

**Member pages:** borrow the Winter / 1 (`15:1197`, sealed) and Winter / 2 (`15:1220`, revealed) treatment. The berry wax seal is the reveal button, and chrome is quieter (no heavy header on the member page). Use batch-1 for everything those two frames don’t cover.

**Winter / 3** (`15:1294`, Admin group page) is **not** the admin spec. Its exclusion copy is wrong: manual exclusions are one-way (“A can’t draw B”); only spouses are skipped in both directions. It also lacks New link (regenerate a leaked link). Use Desktop/Mobile 03 and the Draw panel variants instead.

## Vibe
Cozy and handmade, winter. Snowy paper, handwritten headings, gift-tag and wax-seal details. Must not look like `thanksgiving-rsvp` (no kraft/brown/warm-red palette, no shared fonts).

## Color
Snowy off-white paper background with a subtle paper and light snowfall texture. Midnight blue for primary text and ink. Frosted sage and silver for secondary surfaces, dividers, and accents. Berry red for primary actions (the wax-seal reveal, add item, and other primary buttons).

Tokens from the Figma `v1 Winter Color` variables:
- Paper: `#f2f7f8`
- Midnight: `#14264a`
- Midnight soft: `#42537a`
- Sage frost: `#dceae2`
- Sage mid: `#c7ddd1`
- Sage deep: `#466b5d`
- Silver: `#b7c3cf`
- Silver frost: `#e5ebf1`
- Snow: `#c2d2e1`
- Berry: `#c80f3f`
- Surface: `#ffffff`
- On dark: `#f5fafc`

## Type
Load via `next/font/google`:
- **Caveat** for headings
- **Nunito** for body
- **Courier Prime** for small labels (gift-tag “To:”, stamps, metadata)

## Motifs
- Gift tag with “To: [name]” on the member page
- Berry wax seal as the reveal button, before the match is shown
- Stamp-style “Drawn!” badge after the draw
- Stitched or twine dividers

## Layout
Member pages are mobile-first (390px). The admin group page is desktop-first, but still usable on a phone. Keep text large and readable for grandparents.

## Rules
Admin views never show pairings. Manual exclusions are one-way. Spouses can’t draw each other in either direction.

## Designed in code during build
These states are not fully framed in Figma; design them in code, using existing components where they exist:
- Post-draw admin: reset allowed vs locked (use the Draw panel variants)
- Wrong-passphrase error
- Edit / remove member
- Member pre-draw waiting page, with wishlist editing
- Create / empty group state
