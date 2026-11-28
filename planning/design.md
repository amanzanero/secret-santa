# Secret Santa: design direction

Signed off by Andrew on 2026-11-27.

## Source of truth
The [v1 designs](https://www.figma.com/design/VHpp8YKuNGorKFYOA70DRF/Secret-Santa?node-id=8-2) page is the reference for screens and flows: use every desktop and mobile screen and component on that page.

The three **Winter /** frames set the visual style:
- **Winter / 1 Member page, sealed**
- **Winter / 2 Member page, revealed**
- **Winter / 3 Admin group page**

Where older frames differ in color or type, follow the Winter frames and the tokens in this doc.

## Vibe
Cozy and handmade, winter. Snowy paper, handwritten headings, gift-tag and wax-seal details. Must not look like `thanksgiving-rsvp` (no kraft/brown/warm-red palette, no shared fonts).

## Color
Snowy off-white paper background with a subtle paper and light snowfall texture. Midnight blue for primary text and ink. Frosted sage and silver for secondary surfaces, dividers, and accents. Berry red only for the primary action (wax-seal reveal, add item).

Starting tokens (match the Figma `v1 Winter Color` variables if they differ):
- Paper: `#F6F3EC`
- Ink / midnight blue: `#12233F`
- Frosted sage: `#9BB8A8`
- Silver: `#C5CDD6`
- Berry red: `#C41E3A`

## Type
Load via `next/font/google`:
- **Caveat** for headings
- **Nunito** for body
- **Courier Prime** for small labels (gift-tag "To:", stamps, metadata)

## Motifs
- Gift tag with "To: [name]" on the member page
- Wax-seal reveal before the match is shown
- Stamp-style "Drawn!" badge after the draw
- Stitched or twine dividers

## Layout
Member pages are mobile-first (390px). The admin group page is desktop-first, but still usable on a phone. Keep text large and readable for grandparents.

## Rules
Admin views never show pairings.
