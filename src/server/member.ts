/**
 * What a private link can do. This is the ONLY module that reads the assignments
 * table, and only the member page (/m/[token]) may import it.
 */
import { and, asc, count, eq } from "drizzle-orm";
import { assignments, groups, members, wishlistItems } from "@/db/schema";
import { fetchLinkPreview, isBotCheckTitle } from "@/lib/link-preview";
import { cleanText, isUuid, lockGroup, UserError, type Db } from "./common";

export const MAX_WISHES = 20;
const BAD_LINK = "This link doesn't work any more. Ask for a new one.";

async function findByToken(db: Db, token: string) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const [row] = await db
    .select({ member: members, group: groups })
    .from(members)
    .innerJoin(groups, eq(groups.id, members.groupId))
    .where(eq(members.token, token));
  return row ?? null;
}

async function wishlistOf(db: Db, memberId: string) {
  const rows = await db
    .select({
      id: wishlistItems.id,
      title: wishlistItems.title,
      url: wishlistItems.url,
      note: wishlistItems.note,
      previewTitle: wishlistItems.previewTitle,
      previewImage: wishlistItems.previewImage,
      previewSite: wishlistItems.previewSite,
    })
    .from(wishlistItems)
    .where(eq(wishlistItems.memberId, memberId))
    .orderBy(asc(wishlistItems.createdAt), asc(wishlistItems.id));
  // Bot-check previews saved by earlier versions show as a plain link.
  return rows.map((wish) =>
    isBotCheckTitle(wish.previewTitle) ? { ...wish, previewTitle: null, previewImage: null, previewSite: null } : wish,
  );
}

export type Wish = Awaited<ReturnType<typeof wishlistOf>>[number];

/** The page before any reveal. Never includes the match. */
export async function getMemberView(db: Db, token: string) {
  const found = await findByToken(db, token);
  if (!found) return null;
  const { member, group } = found;
  return {
    name: member.name,
    groupName: group.name,
    budget: group.budget,
    exchangeDate: group.exchangeDate,
    drawn: group.drawnAt !== null,
    wishlist: await wishlistOf(db, member.id),
  };
}

export type Match = { name: string; wishlist: Wish[]; budget: number; exchangeDate: string };

/** Breaks the seal. The first call marks the member as opened, which locks the draw reset. */
export async function revealMatch(db: Db, token: string): Promise<Match> {
  const found = await findByToken(db, token);
  if (!found) throw new UserError(BAD_LINK);
  return db.transaction(async (tx) => {
    const group = await lockGroup(tx, found.group.id);
    // Check the token again under the lock, in case the link was just replaced.
    const [me] = await tx.select().from(members).where(eq(members.token, token));
    if (!me) throw new UserError(BAD_LINK);
    const [match] = group.drawnAt
      ? await tx
          .select({ id: members.id, name: members.name })
          .from(assignments)
          .innerJoin(members, eq(members.id, assignments.receiverId))
          .where(eq(assignments.giverId, me.id))
      : [];
    if (!match) throw new UserError("Names haven't been drawn yet. Check back soon.");
    if (!me.openedAt) await tx.update(members).set({ openedAt: new Date() }).where(eq(members.id, me.id));
    return {
      name: match.name,
      wishlist: await wishlistOf(tx, match.id),
      budget: group.budget,
      exchangeDate: group.exchangeDate,
    };
  });
}

export type WishInput = { title: string; url: string; note: string };

function cleanWish(input: WishInput) {
  const title = cleanText(input.title, "what you'd like", 100);
  let url: string | null = input.url.trim() || null;
  if (url) {
    // People paste "example.com/thing". Only web links are allowed.
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
    let parsed: URL | null = null;
    try {
      parsed = new URL(url);
    } catch {}
    if (!parsed || !["http:", "https:"].includes(parsed.protocol) || !parsed.hostname.includes(".") || url.length > 500) {
      throw new UserError("That link doesn't look like a web address.");
    }
    url = parsed.href;
  }
  const note = input.note.trim() || null;
  if (note && note.length > 300) throw new UserError("Keep the note under 300 characters.");
  return { title, url, note };
}

/** The preview columns for a link. All empty when there's no link or the page can't be read. */
async function previewColumns(url: string | null) {
  const preview = url ? await fetchLinkPreview(url) : null;
  return {
    previewTitle: preview?.title ?? null,
    previewImage: preview?.image ?? null,
    previewSite: preview?.site ?? null,
  };
}

/** Adds a wish, or edits it when `id` is given. Only ever touches the link owner's list. */
export async function saveWish(db: Db, token: string, id: string | null, input: WishInput) {
  const found = await findByToken(db, token);
  if (!found) throw new UserError(BAD_LINK);
  const values = cleanWish(input);
  const memberId = found.member.id;
  // The preview fetch can take seconds, so it must stay outside any transaction or lock.
  if (id) {
    const mine = and(eq(wishlistItems.id, id), eq(wishlistItems.memberId, memberId));
    const [old] = isUuid(id) ? await db.select().from(wishlistItems).where(mine) : [];
    if (!old) throw new UserError("That wish was already removed.");
    const fresh = await previewColumns(values.url);
    // Always fetch again, but a bad fetch of the same link mustn't wipe out a good preview.
    const worse =
      (!fresh.previewTitle && !fresh.previewImage && !fresh.previewSite) || (old.previewImage && !fresh.previewImage);
    const keep = worse && old.url === values.url && !isBotCheckTitle(old.previewTitle);
    const updated = await db
      .update(wishlistItems)
      .set(keep ? values : { ...values, ...fresh })
      .where(mine)
      .returning({ id: wishlistItems.id });
    if (!updated.length) throw new UserError("That wish was already removed.");
    return;
  }
  const preview = await previewColumns(values.url);
  const [{ n }] = await db.select({ n: count() }).from(wishlistItems).where(eq(wishlistItems.memberId, memberId));
  if (n >= MAX_WISHES) throw new UserError(`A wishlist can hold ${MAX_WISHES} things. Delete one first.`);
  await db.insert(wishlistItems).values({ ...values, ...preview, memberId });
}

export async function deleteWish(db: Db, token: string, id: string) {
  const found = await findByToken(db, token);
  if (!found) throw new UserError(BAD_LINK);
  if (!isUuid(id)) return;
  await db.delete(wishlistItems).where(and(eq(wishlistItems.id, id), eq(wishlistItems.memberId, found.member.id)));
}
