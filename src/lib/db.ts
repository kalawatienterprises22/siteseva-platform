import "server-only";
import { attachDatabasePool } from "@vercel/functions";
import { Pool } from "pg";

declare global {
  // Reuse one pool across warm serverless invocations.
  // eslint-disable-next-line no-var
  var siteSevaPool: Pool | undefined;
}

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not configured");

  const pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 60_000,
    connectionTimeoutMillis: 5_000,
    ssl: { rejectUnauthorized: true },
    application_name: "siteseva-platform",
  });
  // Lets Fluid compute keep warm connections between requests and close them before the instance suspends.
  attachDatabasePool(pool);
  return pool;
}

export function getDb(): Pool {
  if (!global.siteSevaPool) global.siteSevaPool = createPool();
  return global.siteSevaPool;
}
