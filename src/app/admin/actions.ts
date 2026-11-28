"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { rateLimit } from "@/lib/rate-limit";
import * as admin from "@/server/admin";
import { UserError } from "@/server/common";
import { clientKey, db, requireAdmin } from "@/server/context";
import { createHostSessionValue, HOST_COOKIE, HOST_SESSION_SECONDS, passphraseMatches } from "@/server/session";

export type Result = { error?: string };

const text = (data: FormData, key: string) => String(data.get(key) ?? "");

/** Every change goes through here: check the session, run it, refresh the admin pages. */
async function change(work: () => Promise<unknown>): Promise<Result> {
  await requireAdmin();
  try {
    await work();
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    throw e;
  }
  revalidatePath("/admin", "layout");
  return {};
}

export async function loginAction(_prev: Result, data: FormData): Promise<Result> {
  if (!rateLimit(`admin:${await clientKey()}`, 5, 60_000)) return { error: "Too many tries. Wait a minute, then try again." };
  if (!passphraseMatches(text(data, "passphrase"))) return { error: "That passphrase doesn’t match. Check it and try again." };
  const jar = await cookies();
  jar.set(HOST_COOKIE, createHostSessionValue(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: HOST_SESSION_SECONDS,
  });
  redirect("/admin");
}

export async function logoutAction() {
  (await cookies()).delete(HOST_COOKIE);
  redirect("/admin/login");
}

const groupInput = (data: FormData) => ({
  name: text(data, "name"),
  budget: text(data, "budget"),
  exchangeDate: text(data, "exchangeDate"),
});

export async function createGroupAction(data: FormData): Promise<Result> {
  let id = "";
  const result = await change(async () => (id = await admin.createGroup(db(), groupInput(data))));
  if (result.error) return result;
  redirect(`/admin/groups/${id}`);
}

export async function updateGroupAction(groupId: string, data: FormData) {
  return change(() => admin.updateGroup(db(), groupId, groupInput(data)));
}

const memberInput = (data: FormData) => ({ name: text(data, "name"), spouseId: text(data, "spouseId") || null });

export async function addMemberAction(groupId: string, data: FormData) {
  return change(() => admin.addMember(db(), groupId, memberInput(data)));
}

export async function updateMemberAction(groupId: string, memberId: string, data: FormData) {
  return change(() => admin.updateMember(db(), groupId, memberId, memberInput(data)));
}

export async function removeMemberAction(groupId: string, memberId: string) {
  return change(() => admin.removeMember(db(), groupId, memberId));
}

export async function regenerateLinkAction(groupId: string, memberId: string) {
  return change(() => admin.regenerateLink(db(), groupId, memberId));
}

export async function addExclusionAction(groupId: string, data: FormData) {
  return change(() => admin.addExclusion(db(), groupId, text(data, "giverId"), text(data, "receiverId")));
}

export async function removeExclusionAction(groupId: string, giverId: string, receiverId: string) {
  return change(() => admin.removeExclusion(db(), groupId, giverId, receiverId));
}

export async function drawAction(groupId: string) {
  return change(() => admin.runDraw(db(), groupId));
}

export async function resetDrawAction(groupId: string) {
  return change(() => admin.resetDraw(db(), groupId));
}
