import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * Fixed-window rate limiter on the shared rate_limit table (works across serverless instances).
 * Returns true when the request is allowed.
 */
export async function rateLimit(key: string, max: number, windowSeconds: number): Promise<boolean> {
  const now = Date.now();
  const windowStart = now - windowSeconds * 1000;
  const k = `app:${key}`;
  const res = await db.execute<{ count: number }>(sql`
    insert into rate_limit (key, count, last_request) values (${k}, 1, ${now})
    on conflict (key) do update set
      count = case when rate_limit.last_request < ${windowStart} then 1 else rate_limit.count + 1 end,
      last_request = case when rate_limit.last_request < ${windowStart} then ${now} else rate_limit.last_request end
    returning count`);
  return Number(res.rows[0]?.count ?? 0) <= max;
}
