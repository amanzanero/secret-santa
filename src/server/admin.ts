/**
 * Everything the admin can do. Nothing here reads the assignments table: it is
 * only inserted into (draw) and deleted from (reset). Keep it that way.
 */
import { randomBytes, randomInt } from "node:crypto";
import { and, asc, count, desc, eq, inArray, isNotNull, ne } from "drizzle-orm";
import { assignments, exclusions, groups, members, wishlistItems } from "@/db/schema";
import { drawNames } from "@/lib/draw";
import { cleanText, isUuid, lockGroup, UserError, type Db } from "./common";

export const newToken = () => randomBytes(24).toString("base64url");

export type GroupInput = { name: string; budget: string; exchangeDate: string };

function cleanGroup(input: GroupInput) {
  const name = cleanText(input.name, "a group name", 60);
  const budget = Number(input.budget);
  if (!Number.isInteger(budget) || budget < 1 || budget > 100000) throw new UserError("Enter the budget as a whole dollar amount.");
  const day = input.exchangeDate;
  const parsed = new Date(`${day}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) {
    throw new UserError("Pick an exchange date.");
  }
  return { name, budget, exchangeDate: day };
}

export async function listGroups(db: Db) {
  const rows = await db.select().from(groups).orderBy(desc(groups.createdAt));
  const counts = await db.select({ groupId: members.groupId, n: count() }).from(members).groupBy(members.groupId);
  return rows.map((g) => ({ ...g, memberCount: counts.find((c) => c.groupId === g.id)?.n ?? 0 }));
}

export async function createGroup(db: Db, input: GroupInput) {
  const [row] = await db.insert(groups).values(cleanGroup(input)).returning({ id: groups.id });
  return row.id;
}

export async function updateGroup(db: Db, groupId: string, input: GroupInput) {
  const values = cleanGroup(input);
  await db.transaction(async (tx) => {
    await lockGroup(tx, groupId);
    await tx.update(groups).set(values).where(eq(groups.id, groupId));
  });
}

export async function getGroupDetail(db: Db, groupId: string) {
  if (!isUuid(groupId)) return null;
  const [group] = await db.select().from(groups).where(eq(groups.id, groupId));
  if (!group) return null;
  const rows = await db.select().from(members).where(eq(members.groupId, groupId)).orderBy(asc(members.createdAt), asc(members.name));
  const ids = rows.map((m) => m.id);
  const rules = ids.length ? await db.select().from(exclusions).where(inArray(exclusions.giverId, ids)) : [];
  const wished = ids.length
    ? await db.selectDistinct({ memberId: wishlistItems.memberId }).from(wishlistItems).where(inArray(wishlistItems.memberId, ids))
    : [];
  const withWishlist = new Set(wished.map((w) => w.memberId));
  const nameOf = new Map(rows.map((m) => [m.id, m.name]));
  return {
    group,
    members: rows.map((m) => ({
      id: m.id,
      name: m.name,
      token: m.token,
      spouseId: m.spouseId,
      spouseName: m.spouseId ? (nameOf.get(m.spouseId) ?? null) : null,
      opened: m.openedAt !== null,
      hasWishlist: withWishlist.has(m.id),
    })),
    exclusions: rules
      .map((r) => ({ ...r, giverName: nameOf.get(r.giverId)!, receiverName: nameOf.get(r.receiverId)! }))
      .sort((a, b) => a.giverName.localeCompare(b.giverName) || a.receiverName.localeCompare(b.receiverName)),
    resetLocked: rows.some((m) => m.openedAt !== null),
  };
}

export type GroupDetail = NonNullable<Awaited<ReturnType<typeof getGroupDetail>>>;

const LOCKED_BY_DRAW = "Names are already drawn, so this can't change. Reset the draw first, if it isn't locked.";

async function memberIn(tx: Db, groupId: string, memberId: string) {
  const [m] = isUuid(memberId)
    ? await tx.select().from(members).where(and(eq(members.id, memberId), eq(members.groupId, groupId)))
    : [];
  if (!m) throw new UserError("That person is no longer in this group.");
  return m;
}

async function assertNameFree(tx: Db, groupId: string, name: string, exceptId?: string) {
  const rows = await tx
    .select({ name: members.name })
    .from(members)
    .where(and(eq(members.groupId, groupId), exceptId ? ne(members.id, exceptId) : undefined));
  if (rows.some((r) => r.name.toLowerCase() === name.toLowerCase())) {
    throw new UserError(`${name} is already in this group. Add a last initial to tell them apart.`);
  }
}

/** Keeps the spouse link on both people. */
async function setSpouse(tx: Db, groupId: string, memberId: string, spouseId: string | null) {
  const me = await memberIn(tx, groupId, memberId);
  if (me.spouseId === spouseId) return;
  if (spouseId) {
    if (spouseId === memberId) throw new UserError("A person can't be their own spouse.");
    const other = await memberIn(tx, groupId, spouseId);
    if (other.spouseId) throw new UserError(`${other.name} already has a spouse. Clear that first.`);
  }
  if (me.spouseId) await tx.update(members).set({ spouseId: null }).where(eq(members.id, me.spouseId));
  await tx.update(members).set({ spouseId }).where(eq(members.id, memberId));
  if (spouseId) await tx.update(members).set({ spouseId: memberId }).where(eq(members.id, spouseId));
}

export async function addMember(db: Db, groupId: string, input: { name: string; spouseId: string | null }) {
  const name = cleanText(input.name, "a name", 40);
  return db.transaction(async (tx) => {
    const group = await lockGroup(tx, groupId);
    if (group.drawnAt) throw new UserError(LOCKED_BY_DRAW);
    await assertNameFree(tx, groupId, name);
    const [row] = await tx.insert(members).values({ groupId, name, token: newToken() }).returning({ id: members.id });
    if (input.spouseId) await setSpouse(tx, groupId, row.id, input.spouseId);
    return row.id;
  });
}

/** After the draw the name can still be fixed, but the spouse (a draw rule) can't change. */
export async function updateMember(db: Db, groupId: string, memberId: string, input: { name: string; spouseId: string | null }) {
  const name = cleanText(input.name, "a name", 40);
  await db.transaction(async (tx) => {
    const group = await lockGroup(tx, groupId);
    const me = await memberIn(tx, groupId, memberId);
    if (group.drawnAt && me.spouseId !== input.spouseId) throw new UserError(LOCKED_BY_DRAW);
    await assertNameFree(tx, groupId, name, memberId);
    await tx.update(members).set({ name }).where(eq(members.id, memberId));
    await setSpouse(tx, groupId, memberId, input.spouseId);
  });
}

export async function removeMember(db: Db, groupId: string, memberId: string) {
  await db.transaction(async (tx) => {
    const group = await lockGroup(tx, groupId);
    if (group.drawnAt) throw new UserError(LOCKED_BY_DRAW);
    await memberIn(tx, groupId, memberId);
    // The database clears the spouse link, exclusions and wishlist.
    await tx.delete(members).where(eq(members.id, memberId));
  });
}

export async function regenerateLink(db: Db, groupId: string, memberId: string) {
  await db.transaction(async (tx) => {
    await lockGroup(tx, groupId);
    await memberIn(tx, groupId, memberId);
    // openedAt stays: whoever used the old link may already have seen a name.
    await tx.update(members).set({ token: newToken() }).where(eq(members.id, memberId));
  });
}

export async function addExclusion(db: Db, groupId: string, giverId: string, receiverId: string) {
  await db.transaction(async (tx) => {
    const group = await lockGroup(tx, groupId);
    if (group.drawnAt) throw new UserError(LOCKED_BY_DRAW);
    if (!giverId || !receiverId) throw new UserError("Pick both people.");
    if (giverId === receiverId) throw new UserError("Nobody can draw themselves already. Pick two different people.");
    await memberIn(tx, groupId, giverId);
    await memberIn(tx, groupId, receiverId);
    await tx.insert(exclusions).values({ giverId, receiverId }).onConflictDoNothing();
  });
}

export async function removeExclusion(db: Db, groupId: string, giverId: string, receiverId: string) {
  await db.transaction(async (tx) => {
    const group = await lockGroup(tx, groupId);
    if (group.drawnAt) throw new UserError(LOCKED_BY_DRAW);
    await memberIn(tx, groupId, giverId);
    if (!isUuid(receiverId)) return;
    await tx.delete(exclusions).where(and(eq(exclusions.giverId, giverId), eq(exclusions.receiverId, receiverId)));
  });
}

/** Saves a draw. Returns nothing on purpose: the pairs must not leave this function. */
export async function runDraw(db: Db, groupId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const group = await lockGroup(tx, groupId);
    if (group.drawnAt) throw new UserError("Names are already drawn.");
    const people = await tx.select().from(members).where(eq(members.groupId, groupId));
    const ids = people.map((p) => p.id);
    const rules = ids.length ? await tx.select().from(exclusions).where(inArray(exclusions.giverId, ids)) : [];
    const result = drawNames(people, rules, (n) => randomInt(n));
    if (!result.ok) throw new UserError(result.error);
    try {
      await tx.insert(assignments).values(result.pairs.map((p) => ({ ...p, groupId })));
    } catch {
      // A database error message includes the query values, which are the pairs. Never let it reach a log.
      throw new Error("Saving the draw failed.");
    }
    await tx.update(groups).set({ drawnAt: new Date() }).where(eq(groups.id, groupId));
  });
}

export async function resetDraw(db: Db, groupId: string) {
  await db.transaction(async (tx) => {
    const group = await lockGroup(tx, groupId);
    if (!group.drawnAt) return;
    const [opened] = await tx
      .select({ id: members.id })
      .from(members)
      .where(and(eq(members.groupId, groupId), isNotNull(members.openedAt)))
      .limit(1);
    if (opened) throw new UserError("Reset is locked because someone has already opened their name.");
    await tx.delete(assignments).where(eq(assignments.groupId, groupId));
    await tx.update(groups).set({ drawnAt: null }).where(eq(groups.id, groupId));
  });
}
