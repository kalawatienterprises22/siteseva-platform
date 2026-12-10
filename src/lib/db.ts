import "server-only";
import { Pool, type PoolClient } from "pg";

declare global {
  // Reuse one pool across warm serverless invocations.
  // eslint-disable-next-line no-var
  var siteSevaPool: Pool | undefined;
}

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not configured");

  const parsedUrl = new URL(connectionString);
  const sslMode = parsedUrl.searchParams.get("sslmode");
  if (sslMode && ["prefer", "require", "verify-ca"].includes(sslMode)) {
    parsedUrl.searchParams.set("sslmode", "verify-full");
  }

  return new Pool({
    connectionString: parsedUrl.toString(),
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
    ssl: { rejectUnauthorized: true },
    application_name: "siteseva-platform",
  });
}

export function getDb(): Pool {
  if (!global.siteSevaPool) global.siteSevaPool = createPool();
  return global.siteSevaPool;
}


type ScopedQueryTask = (client: PoolClient) => Promise<unknown>;

/**
 * Run independent, user-scoped read queries across separate pooled clients.
 * Each client gets its own transaction-local RLS context; queries assigned to
 * the same client remain sequential, never overlapping on one pg Client.
 */
export async function runUserScopedQueries<const T extends readonly ScopedQueryTask[]>(
  userId: string,
  isSuperAdmin: boolean,
  tasks: T,
): Promise<{ [K in keyof T]: T[K] extends ScopedQueryTask ? Awaited<ReturnType<T[K]>> : never }> {
  if (tasks.length === 0) return [] as unknown as { [K in keyof T]: T[K] extends ScopedQueryTask ? Awaited<ReturnType<T[K]>> : never };

  const workerCount = Math.min(tasks.length, 5);
  const clients = await Promise.all(
    Array.from({ length: workerCount }, () => getDb().connect()),
  );

  try {
    const setup = await Promise.allSettled(
      clients.map(async (client) => {
        await client.query("BEGIN");
        await client.query(
          "SELECT set_config('app.user_id',$1,true), set_config('app.is_super_admin',$2,true)",
          [userId, isSuperAdmin ? "true" : "false"],
        );
      }),
    );
    const setupFailure = setup.find((result) => result.status === "rejected");
    if (setupFailure?.status === "rejected") throw setupFailure.reason;

    const results: unknown[] = new Array(tasks.length);
    const workers = await Promise.allSettled(
      clients.map(async (client, workerIndex) => {
        for (let index = workerIndex; index < tasks.length; index += workerCount) {
          results[index] = await tasks[index](client);
        }
      }),
    );
    const workerFailure = workers.find((result) => result.status === "rejected");
    if (workerFailure?.status === "rejected") throw workerFailure.reason;

    const commits = await Promise.allSettled(clients.map((client) => client.query("COMMIT")));
    const commitFailure = commits.find((result) => result.status === "rejected");
    if (commitFailure?.status === "rejected") throw commitFailure.reason;

    return results as { [K in keyof T]: T[K] extends ScopedQueryTask ? Awaited<ReturnType<T[K]>> : never };
  } catch (error) {
    await Promise.allSettled(clients.map((client) => client.query("ROLLBACK")));
    throw error;
  } finally {
    clients.forEach((client) => client.release());
  }
}
