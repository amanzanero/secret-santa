import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const groups = pgTable(
  "groups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    /** Whole dollars. */
    budget: integer("budget").notNull(),
    exchangeDate: date("exchange_date", { mode: "string" }).notNull(),
    /** Set when the draw is saved, cleared by a reset. */
    drawnAt: timestamp("drawn_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("groups_budget_positive", sql`${t.budget} >= 1`)],
);

export const members = pgTable(
  "members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Always set on both people of a couple. */
    spouseId: uuid("spouse_id").references((): AnyPgColumn => members.id, { onDelete: "set null" }),
    /** The secret part of the private link. Kept readable so the admin can copy it again. */
    token: text("token").notNull().unique(),
    /** First time this member revealed their match. Any value here locks the reset. */
    openedAt: timestamp("opened_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("members_group_idx").on(t.groupId)],
);

/** One way: the giver can't draw the receiver. */
export const exclusions = pgTable(
  "exclusions",
  {
    giverId: uuid("giver_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    receiverId: uuid("receiver_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.giverId, t.receiverId] })],
);

export const wishlistItems = pgTable(
  "wishlist_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    url: text("url"),
    note: text("note"),
    /** Link preview, read from the page once when the wish is saved. */
    previewTitle: text("preview_title"),
    previewImage: text("preview_image"),
    previewSite: text("preview_site"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("wishlist_member_idx").on(t.memberId)],
);

/**
 * SECRET: who drew whom. The admin must never see this. Only `src/server/member.ts`
 * may read it (see AGENTS.md); admin code only inserts and deletes.
 */
export const assignments = pgTable("assignments", {
  giverId: uuid("giver_id")
    .primaryKey()
    .references(() => members.id, { onDelete: "cascade" }),
  receiverId: uuid("receiver_id")
    .notNull()
    .unique()
    .references(() => members.id, { onDelete: "cascade" }),
  groupId: uuid("group_id")
    .notNull()
    .references(() => groups.id, { onDelete: "cascade" }),
});
