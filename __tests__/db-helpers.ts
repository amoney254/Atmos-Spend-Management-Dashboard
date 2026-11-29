// Spins up the real schema in PGlite (Postgres 17 compiled to WASM): the
// Supabase shim, every migration in supabase/migrations, and the demo seed.
// Lets RLS, triggers and SQL functions be tested without Docker.

import fs from "node:fs";
import path from "node:path";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { buildDemoSeedSql, memberId, seedUuid } from "@/lib/db/seed-sql";
import { USERS } from "@/lib/seed/users";

const ROOT = process.cwd();

export function migrationFiles(): string[] {
  const dir = path.join(ROOT, "supabase/migrations");
  return fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((f) => path.join(dir, f));
}

export const authUserId = (userKey: string) => seedUuid("auth-user", userKey);

export async function createTestDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(fs.readFileSync(path.join(ROOT, "supabase/tests/supabase-shim.sql"), "utf8"));
  for (const f of migrationFiles()) await db.exec(fs.readFileSync(f, "utf8"));
  await db.exec(buildDemoSeedSql());
  // A sign-in for every demo member, linked like claim_invites would.
  for (const u of USERS) {
    await db.query("insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())", [authUserId(u.id), u.email]);
    await db.query("update spend.members set user_id = $1 where id = $2", [authUserId(u.id), memberId(u.id)]);
  }
  return db;
}

export type Claims = { sub?: string; aal?: "aal1" | "aal2"; email?: string };

/** Runs `fn` as the `authenticated` role with these JWT claims, like PostgREST does. */
export async function asUser<T>(db: PGlite, claims: Claims | null, fn: (tx: Transaction) => Promise<T>, role = "authenticated"): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ role, aal: "aal1", ...(claims ?? {}) })]);
    return fn(tx);
  });
}

export async function count(tx: Transaction | PGlite, sql: string, params: unknown[] = []): Promise<number> {
  const r = await tx.query<{ n: number }>(`select count(*)::int as n from (${sql}) q`, params);
  return r.rows[0].n;
}
