import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { assignments, wishlistItems } from "@/db/schema";
import { fetchLinkPreview } from "@/lib/link-preview";
import { createTestDb } from "@/test/db";
import * as admin from "./admin";
import type { Db } from "./common";
import * as member from "./member";

// No test may reach the real internet.
vi.mock("@/lib/link-preview", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/link-preview")>()),
  fetchLinkPreview: vi.fn(async () => null),
}));

let db: Db;
let groupId: string;
const ids: Record<string, string> = {};

beforeEach(async () => {
  db = await createTestDb();
  groupId = await admin.createGroup(db, { name: "Cabin", budget: "40", exchangeDate: "2026-12-19" });
  for (const name of ["Juniper", "Basil", "Wren", "Ash"]) {
    ids[name] = await admin.addMember(db, groupId, { name, spouseId: null });
  }
});

const detail = async () => (await admin.getGroupDetail(db, groupId))!;
const tokenOf = async (name: string) => (await detail()).members.find((m) => m.name === name)!.token;

describe("draw and reset", () => {
  it("saves nothing when the draw is impossible", async () => {
    for (const other of ["Basil", "Wren", "Ash"]) await admin.addExclusion(db, groupId, ids.Juniper, ids[other]);
    await expect(admin.runDraw(db, groupId)).rejects.toThrow("Juniper isn't allowed to draw anyone.");
    expect(await db.select().from(assignments)).toHaveLength(0);
    expect((await detail()).group.drawnAt).toBeNull();
  });

  it("fixes the draw once saved", async () => {
    await admin.runDraw(db, groupId);
    await expect(admin.runDraw(db, groupId)).rejects.toThrow("already drawn");
    await expect(admin.addMember(db, groupId, { name: "Rowan", spouseId: null })).rejects.toThrow("already drawn");
    await expect(admin.removeMember(db, groupId, ids.Ash)).rejects.toThrow("already drawn");
    await expect(admin.addExclusion(db, groupId, ids.Ash, ids.Wren)).rejects.toThrow("already drawn");
    await expect(admin.updateMember(db, groupId, ids.Ash, { name: "Ash", spouseId: ids.Wren })).rejects.toThrow("already drawn");
  });

  it("allows reset until someone reveals, then locks it, even after a new link", async () => {
    await admin.runDraw(db, groupId);
    await member.getMemberView(db, await tokenOf("Ash"));
    await admin.resetDraw(db, groupId);
    expect(await db.select().from(assignments)).toHaveLength(0);

    await admin.runDraw(db, groupId);
    const match = await member.revealMatch(db, await tokenOf("Ash"));
    expect(match.name).not.toBe("Ash");
    await admin.regenerateLink(db, groupId, ids.Ash);
    expect((await detail()).resetLocked).toBe(true);
    await expect(admin.resetDraw(db, groupId)).rejects.toThrow("locked");
    expect(await db.select().from(assignments)).toHaveLength(4);
  });
});

describe("members and links", () => {
  it("keeps spouses linked both ways", async () => {
    await admin.updateMember(db, groupId, ids.Juniper, { name: "Juniper", spouseId: ids.Basil });
    const byName = async () => Object.fromEntries((await detail()).members.map((m) => [m.name, m.spouseName]));
    expect(await byName()).toMatchObject({ Juniper: "Basil", Basil: "Juniper" });
    await expect(admin.updateMember(db, groupId, ids.Wren, { name: "Wren", spouseId: ids.Basil })).rejects.toThrow(
      "already has a spouse",
    );
    await admin.removeMember(db, groupId, ids.Basil);
    expect(await byName()).toMatchObject({ Juniper: null });
  });

  it("stops the old link working after a new one", async () => {
    const old = await tokenOf("Wren");
    await admin.regenerateLink(db, groupId, ids.Wren);
    expect(await member.getMemberView(db, old)).toBeNull();
    await expect(member.revealMatch(db, old)).rejects.toThrow("doesn't work");
    expect(await member.getMemberView(db, await tokenOf("Wren"))).not.toBeNull();
  });

  it("only lets a link edit its own wishlist, and only with web links", async () => {
    const wren = await tokenOf("Wren");
    const ash = await tokenOf("Ash");
    await member.saveWish(db, wren, null, { title: "Wool socks", url: "example.com/socks", note: "" });
    const [wish] = (await member.getMemberView(db, wren))!.wishlist;
    expect(wish.url).toBe("https://example.com/socks");
    await expect(member.saveWish(db, ash, wish.id, { title: "Mine now", url: "", note: "" })).rejects.toThrow();
    await member.deleteWish(db, ash, wish.id);
    expect((await member.getMemberView(db, wren))!.wishlist).toHaveLength(1);
    await expect(member.saveWish(db, wren, null, { title: "x", url: "javascript:alert(1)", note: "" })).rejects.toThrow(
      "web address",
    );
  });
});

describe("link previews", () => {
  const fetched = vi.mocked(fetchLinkPreview);
  const socks = { title: "Warm socks", image: "https://example.com/socks.jpg", site: "Sock Shop" };

  beforeEach(() => {
    fetched.mockReset();
    fetched.mockResolvedValue(null);
  });

  it("saves the wish without a preview, then tries again on the next edit", async () => {
    const wren = await tokenOf("Wren");
    const list = async () => (await member.getMemberView(db, wren))!.wishlist;
    const input = { title: "Socks", url: "https://example.com/socks", note: "" };
    await member.saveWish(db, wren, null, input);
    const [wish] = await list();
    expect(wish).toMatchObject({ title: "Socks", previewTitle: null, previewImage: null, previewSite: null });

    fetched.mockResolvedValue(socks);
    await member.saveWish(db, wren, wish.id, input);
    expect((await list())[0]).toMatchObject({ previewTitle: socks.title, previewImage: socks.image, previewSite: socks.site });
  });

  it("fetches on every edit, keeping a good preview when the same link fails", async () => {
    const wren = await tokenOf("Wren");
    const list = async () => (await member.getMemberView(db, wren))!.wishlist;
    const input = { title: "Socks", url: "https://example.com/socks", note: "" };
    fetched.mockResolvedValueOnce(socks);
    await member.saveWish(db, wren, null, input);
    const [{ id }] = await list();

    await member.saveWish(db, wren, id, { ...input, note: "Size medium" });
    expect(fetched).toHaveBeenCalledTimes(2);
    expect((await list())[0]).toMatchObject({ note: "Size medium", previewTitle: socks.title, previewImage: socks.image });

    // A title-only answer doesn't replace a preview that has a picture.
    fetched.mockResolvedValueOnce({ title: "Socks only", image: null, site: null });
    await member.saveWish(db, wren, id, input);
    expect((await list())[0]).toMatchObject({ previewTitle: socks.title, previewImage: socks.image });

    fetched.mockResolvedValueOnce({ ...socks, title: "Warmer socks" });
    await member.saveWish(db, wren, id, input);
    expect((await list())[0]).toMatchObject({ previewTitle: "Warmer socks" });

    await member.saveWish(db, wren, id, { ...input, url: "https://example.com/other" });
    expect(fetched).toHaveBeenLastCalledWith("https://example.com/other");
    expect((await list())[0]).toMatchObject({ previewTitle: null, previewImage: null, previewSite: null });

    fetched.mockResolvedValueOnce(socks);
    await member.saveWish(db, wren, id, input);
    await member.saveWish(db, wren, id, { ...input, url: "" });
    expect((await list())[0]).toMatchObject({ url: null, previewTitle: null, previewImage: null, previewSite: null });
    expect(fetched).toHaveBeenCalledTimes(6);
  });

  it("hides a stored bot-check preview and clears it on the next edit", async () => {
    const wren = await tokenOf("Wren");
    const input = { title: "Hoodie", url: "https://example.com/hoodie", note: "" };
    fetched.mockResolvedValueOnce({ title: "Client Challenge", image: null, site: "Shop" });
    await member.saveWish(db, wren, null, input);
    const [wish] = (await member.getMemberView(db, wren))!.wishlist;
    expect(wish).toMatchObject({ previewTitle: null, previewImage: null, previewSite: null });

    await member.saveWish(db, wren, wish.id, input);
    const [row] = await db.select().from(wishlistItems);
    expect(row).toMatchObject({ previewTitle: null, previewImage: null, previewSite: null });
  });

  it("doesn't fetch for someone else's wish", async () => {
    await member.saveWish(db, await tokenOf("Wren"), null, { title: "Socks", url: "", note: "" });
    const [wish] = (await member.getMemberView(db, await tokenOf("Wren")))!.wishlist;
    const input = { title: "Mine", url: "https://example.com", note: "" };
    await expect(member.saveWish(db, await tokenOf("Ash"), wish.id, input)).rejects.toThrow("already removed");
    expect(fetched).not.toHaveBeenCalled();
  });
});

describe("secrecy", () => {
  it("only the member module and the admin writes touch the assignments table", () => {
    const root = path.resolve(process.cwd(), "src");
    const users = (readdirSync(root, { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f) && !f.includes(".test."))
      .filter((f) => /\bassignments\b/.test(readFileSync(path.join(root, f), "utf8")))
      .sort();
    expect(users).toEqual(["db/schema.ts", "server/admin.ts", "server/member.ts"]);
    const adminSource = readFileSync(path.join(root, "server/admin.ts"), "utf8");
    // Admin code must never select from or join the pairs.
    expect(adminSource).not.toMatch(/(from|Join)\(\s*assignments\b/);
    expect(adminSource).not.toMatch(/query\.assignments/);
  });
});
