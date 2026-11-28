import { eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "@/db/schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/** A problem the person can fix. The message is shown to them. */
export class UserError extends Error {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: string) => UUID.test(s);

export function cleanText(value: string, label: string, max: number) {
  const text = value.trim().replace(/\s+/g, " ");
  if (!text) throw new UserError(`Enter ${label}.`);
  if (text.length > max) throw new UserError(`Keep ${label} under ${max} characters.`);
  return text;
}

/**
 * Locks the group row for the rest of the transaction. Draw, reset, reveal and
 * member changes all take it, so they can't interleave.
 */
export async function lockGroup(tx: Db, groupId: string) {
  if (!isUuid(groupId)) throw new UserError("That group no longer exists.");
  const [group] = await tx.select().from(schema.groups).where(eq(schema.groups.id, groupId)).for("update");
  if (!group) throw new UserError("That group no longer exists.");
  return group;
}
