// Fetches previews again for wishes that have a link but no preview, a saved bot check,
// or a title and no image (the first Amazon previews had a title but no picture).
// Run by hand when preview fetching improves. Safe to run again. Prints counts only.
import postgres from "postgres";
// Node 22.18 and newer can import TypeScript directly.
import { fetchLinkPreview, isBotCheckTitle } from "../src/lib/link-preview.ts";

try {
  process.loadEnvFile(".env.local");
} catch {
  // DATABASE_URL comes from the environment on Railway.
}

if (process.env.LINK_PREVIEWS === "off") {
  console.log("LINK_PREVIEWS=off. Nothing to do.");
  process.exit(0);
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const sql = postgres(url, { max: 1, prepare: false });
try {
  const rows = await sql`
    select id, url, preview_title, preview_image, preview_site from wishlist_items where url is not null`;
  const stale = rows.filter(
    (r) =>
      (!r.preview_title && !r.preview_image && !r.preview_site) ||
      isBotCheckTitle(r.preview_title) ||
      !r.preview_image,
  );
  let found = 0;
  let cleared = 0;
  for (const row of stale) {
    const preview = await fetchLinkPreview(row.url);
    const junk = isBotCheckTitle(row.preview_title);
    if (!preview && !junk) continue;
    // Skips a wish whose link was changed while we were fetching.
    const { count } = await sql`
      update wishlist_items set
        preview_title = ${preview?.title ?? null},
        preview_image = ${preview?.image ?? null},
        preview_site = ${preview?.site ?? null}
      where id = ${row.id} and url = ${row.url}`;
    if (preview) found += count;
    else cleared += count;
  }
  console.log(`Checked ${stale.length} links: ${found} previews added, ${cleared} bot checks cleared.`);
} finally {
  await sql.end();
}
