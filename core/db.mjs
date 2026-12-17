let ready;
async function open() {
  if (!process.env.DATABASE_URL) throw Error("DATABASE_URL missing");
  const { Pool } = await import("pg");
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 3,
    idleTimeoutMillis: 5000,
    connectionTimeoutMillis: 10000,
  });
  if (process.env.VERCEL) {
    const { attachDatabasePool } = await import("@vercel/functions");
    attachDatabasePool(pool);
  }
  const query = async (sql, args = []) => {
    let i = 0;
    return (
      await pool.query(
        sql.replace(/\?/g, () => "$" + ++i),
        args,
      )
    ).rows;
  };
  for (const sql of [
    "CREATE TABLE IF NOT EXISTS gh_users(id text PRIMARY KEY,email text UNIQUE NOT NULL,hash text NOT NULL)",
    "CREATE TABLE IF NOT EXISTS gh_sessions(token text PRIMARY KEY,owner text NOT NULL REFERENCES gh_users(id),expires bigint NOT NULL)",
    "CREATE TABLE IF NOT EXISTS gh_plans(owner text NOT NULL REFERENCES gh_users(id),id text NOT NULL,body text NOT NULL,PRIMARY KEY(owner,id))",
    "CREATE TABLE IF NOT EXISTS gh_paid(owner text NOT NULL,plan text NOT NULL,idx integer NOT NULL,PRIMARY KEY(owner,plan,idx),FOREIGN KEY(owner,plan) REFERENCES gh_plans(owner,id))",
    "CREATE TABLE IF NOT EXISTS gh_push_identity(id integer PRIMARY KEY,jwk text NOT NULL)",
    "CREATE TABLE IF NOT EXISTS gh_push_devices(endpoint text PRIMARY KEY,session text NOT NULL REFERENCES gh_sessions(token) ON DELETE CASCADE,checked_day text NOT NULL DEFAULT '',retry_after bigint NOT NULL DEFAULT 0)",
    "CREATE TABLE IF NOT EXISTS gh_attempts(bucket text PRIMARY KEY,hits integer NOT NULL,expires bigint NOT NULL)",
  ])
    await query(sql);
  return query;
}
export function database() {
  return (ready ??= open().catch((e) => {
    ready = null;
    throw e;
  }));
}
