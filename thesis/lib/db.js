require("./env");
const { Pool } = require("pg");
const fs = require("node:fs");
const { AsyncLocalStorage } = require("node:async_hooks");
const context = new AsyncLocalStorage();
let pool;
function rawDatabase() {
  if (!process.env.DATABASE_URL)
    throw Object.assign(
      Error("DATABASE_URL is not configured. See README for PostgreSQL setup."),
      { status: 503 },
    );
  if (!pool) {
    let connectionString = process.env.DATABASE_URL;
    let ssl;
    if (process.env.DATABASE_SSL_CA_FILE) {
      const uri = new URL(connectionString);
      for (const key of ["sslmode", "sslrootcert", "sslcert", "sslkey", "uselibpqcompat"]) uri.searchParams.delete(key);
      connectionString = uri.toString();
      ssl = {ca: fs.readFileSync(process.env.DATABASE_SSL_CA_FILE, "utf8"), rejectUnauthorized: true};
    }
    pool = new Pool({
      connectionString,
      ...(ssl ? {ssl} : {}),
      connectionTimeoutMillis: 15000,
      max: 10,
    });
    pool.on("error", () =>
      console.error(
        "PostgreSQL idle connection failed. Subsequent requests will retry.",
      ),
    );
  }
  return pool;
}
function database() {
  return context.getStore() ? {query:(...args)=>transaction(client=>client.query(...args))} : rawDatabase();
}
async function transaction(fn) {
  const c = await rawDatabase().connect();
  try {
    await c.query("BEGIN");
    const scope = context.getStore();
    if (scope && !scope.maintenance) await c.query('SET LOCAL ROLE policylens_runtime');
    if (scope) await c.query("SELECT set_config('policylens.org',$1,true),set_config('policylens.actor',$2,true),set_config('policylens.maintenance',$3,true)",[
      scope.orgId || "",scope.userId || "",scope.maintenance?"on":"off",
    ]);
    const r = await fn(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
module.exports = {
  database,
  rawDatabase,
  scope: (identity, fn) => context.run(identity, fn),
  identity: () => context.getStore(),
  transaction,
  setDatabase(db) {
    pool = db;
    process.env.DATABASE_URL ||= "injected-test-database";
  },
  async close() {
    if (pool) await pool.end();
    pool = null;
  },
};
