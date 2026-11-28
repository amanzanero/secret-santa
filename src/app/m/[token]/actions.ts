"use server";

import { revalidatePath } from "next/cache";
import { UserError } from "@/server/common";
import { db } from "@/server/context";
import { deleteWish, revealMatch, saveWish, type Match } from "@/server/member";

type Result = { error?: string };

const userError = (e: unknown): Result => {
  if (e instanceof UserError) return { error: e.message };
  throw e;
};

/** The only way a match leaves the server, and only for the holder of that private link. */
export async function revealAction(token: string): Promise<{ match?: Match; error?: string }> {
  try {
    return { match: await revealMatch(db(), String(token)) };
  } catch (e) {
    return userError(e);
  }
}

export async function saveWishAction(token: string, id: string | null, data: FormData): Promise<Result> {
  const text = (key: string) => String(data.get(key) ?? "");
  try {
    await saveWish(db(), String(token), id, { title: text("title"), url: text("url"), note: text("note") });
  } catch (e) {
    return userError(e);
  }
  revalidatePath("/m/[token]", "page");
  return {};
}

export async function deleteWishAction(token: string, id: string): Promise<Result> {
  try {
    await deleteWish(db(), String(token), String(id));
  } catch (e) {
    return userError(e);
  }
  revalidatePath("/m/[token]", "page");
  return {};
}
