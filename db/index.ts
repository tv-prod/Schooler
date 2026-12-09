import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type DB = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __tvPool?: Pool; __tvDb?: DB };

function createPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  return new Pool({
    connectionString,
    max: process.env.VERCEL ? 5 : 10,
    idleTimeoutMillis: 10_000,
    ssl: /sslmode=require|neon\.tech/.test(connectionString) ? { rejectUnauthorized: true } : undefined,
  });
}

/** Lazily created so `next build` doesn't need a database. */
export function getDb(): DB {
  if (!globalForDb.__tvDb) {
    globalForDb.__tvPool ??= createPool();
    globalForDb.__tvDb = drizzle(globalForDb.__tvPool, { schema });
  }
  return globalForDb.__tvDb;
}

export const db = new Proxy({} as DB, {
  get(_t, prop) {
    const real = getDb() as unknown as Record<string | symbol, unknown>;
    const value = real[prop];
    return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(real) : value;
  },
});

export { schema };
