// Regenerates supabase/seed/*.sql from lib/seed.
//   npm run db:seed:generate
import fs from "node:fs";
import path from "node:path";
import { buildDemoSeedSql, buildLocalAuthSql } from "@/lib/db/seed-sql";

const dir = path.join(process.cwd(), "supabase", "seed");
fs.mkdirSync(dir, { recursive: true });
const demo = buildDemoSeedSql();
fs.writeFileSync(path.join(dir, "01_demo_data.sql"), demo);
fs.writeFileSync(path.join(dir, "02_local_auth_users.sql"), buildLocalAuthSql());
console.log(`wrote supabase/seed/01_demo_data.sql (${(demo.length / 1e6).toFixed(1)} MB) and 02_local_auth_users.sql`);
