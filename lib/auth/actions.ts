"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { siteUrl } from "@/lib/env";
import { getAuthProvider, getViewer } from "./server";
import { AUTH_CALLBACK_PATH, LOGIN_PATH, safeNextPath } from "./policy";
import type { TotpEnrollment } from "./provider";

export type FormState = { error?: string; sent?: boolean };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function origin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  return siteUrl(host ? `${proto}://${host}` : undefined);
}

function field(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v.trim() : "";
}

export async function signInWithPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = field(formData, "email").toLowerCase();
  const password = typeof formData.get("password") === "string" ? (formData.get("password") as string) : "";
  if (!EMAIL.test(email) || !password) return { error: "invalid_credentials" };
  const auth = await getAuthProvider();
  const res = await auth.signInWithPassword(email, password);
  if (!res.ok) return { error: res.code };
  await auth.claimInvites();
  redirect(safeNextPath(field(formData, "next")));
}

export async function sendSignInLinkAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = field(formData, "email").toLowerCase();
  if (!EMAIL.test(email)) return { error: "invalid_email" };
  const next = safeNextPath(field(formData, "next"));
  const auth = await getAuthProvider();
  const res = await auth.sendSignInLink(email, `${await origin()}${AUTH_CALLBACK_PATH}?next=${encodeURIComponent(next)}`);
  // Same answer whether or not the address has an account, so the form can't be used to probe for members.
  if (!res.ok && res.code === "rate_limited") return { error: res.code };
  return { sent: true };
}

export async function signInWithGoogleAction(formData: FormData): Promise<void> {
  const next = safeNextPath(field(formData, "next"));
  const auth = await getAuthProvider();
  const res = await auth.oauthUrl("google", `${await origin()}${AUTH_CALLBACK_PATH}?next=${encodeURIComponent(next)}`);
  redirect(res.ok ? res.url : `${LOGIN_PATH}?error=oauth`);
}

export async function signOutAction(): Promise<void> {
  const auth = await getAuthProvider();
  await auth.signOut();
  redirect(LOGIN_PATH);
}

export async function startTotpEnrollmentAction(): Promise<{ enrollment?: TotpEnrollment; error?: string }> {
  const viewer = await getViewer();
  if (!viewer) return { error: "signed_out" };
  const auth = await getAuthProvider();
  const res = await auth.enrollTotp();
  return res.ok ? { enrollment: res.enrollment } : { error: res.code };
}

export async function verifyTotpAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const code = field(formData, "code").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(code)) return { error: "invalid_code" };
  const factorId = field(formData, "factorId") || undefined;
  const auth = await getAuthProvider();
  const res = await auth.verifyTotp(code, factorId);
  if (!res.ok) return { error: res.code };
  redirect(safeNextPath(field(formData, "next")));
}
