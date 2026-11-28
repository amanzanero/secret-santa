import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import type { Db } from "./common";
import { HOST_COOKIE, verifyHostSessionValue } from "./session";

export const db = () => getDb() as unknown as Db;

export async function isAdmin() {
  const jar = await cookies();
  return verifyHostSessionValue(jar.get(HOST_COOKIE)?.value);
}

export async function requireAdmin() {
  if (!(await isAdmin())) redirect("/admin/login");
}

export async function clientKey() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
}

/** The base for member links. SITE_URL wins; otherwise use the address the admin is on. */
export async function siteUrl() {
  const configured = process.env.SITE_URL?.replace(/\/+$/, "");
  if (configured) return configured;
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
}
