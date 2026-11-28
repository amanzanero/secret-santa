import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "@/db/schema";
import type { Db } from "@/server/common";

/** A fresh in-memory Postgres with the real migrations applied. */
export async function createTestDb() {
  const client = new PGlite();
  const dir = path.resolve(process.cwd(), "drizzle");
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    for (const stmt of readFileSync(path.join(dir, f), "utf8").split("--> statement-breakpoint")) await client.exec(stmt);
  }
  return drizzle(client, { schema }) as unknown as Db;
}
