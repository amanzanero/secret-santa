// Runs before each deploy on Railway, where it does nothing: real groups are made in the admin.
// With SEED_DEMO=1 (local dev and verify) it adds one demo group of made-up people,
// but only when there are no groups yet. It never draws names and never prints links.
import { randomBytes } from "node:crypto";
import postgres from "postgres";

try {
  process.loadEnvFile(".env.local");
} catch {
  // DATABASE_URL comes from the environment on Railway.
}

if (process.env.SEED_DEMO !== "1") {
  console.log("Nothing to seed. Set SEED_DEMO=1 to add a demo group.");
  process.exit(0);
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const sql = postgres(url, { max: 1, prepare: false });
try {
  const [{ n }] = await sql`select count(*)::int as n from groups`;
  if (n > 0) {
    console.log("Groups already exist. Skipping seed.");
  } else {
    await sql.begin(async (tx) => {
      const [group] = await tx`
        insert into groups (name, budget, exchange_date)
        values ('Evergreen Cabin', 40, '2026-12-19') returning id`;
      const ids = {};
      for (const name of ["Juniper", "Basil", "Clementine", "Rowan", "Wren", "Ash"]) {
        const [m] = await tx`
          insert into members (group_id, name, token)
          values (${group.id}, ${name}, ${randomBytes(24).toString("base64url")}) returning id`;
        ids[name] = m.id;
      }
      await tx`update members set spouse_id = ${ids.Basil} where id = ${ids.Juniper}`;
      await tx`update members set spouse_id = ${ids.Juniper} where id = ${ids.Basil}`;
      await tx`insert into exclusions (giver_id, receiver_id) values (${ids.Wren}, ${ids.Ash})`;
    });
    console.log("Seeded the demo group.");
  }
} finally {
  await sql.end();
}
