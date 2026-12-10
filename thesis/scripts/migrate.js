require("../lib/env");
// Administrative migrations use Neon's direct endpoint, not its transaction pooler.
if (require.main === module && (process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL_UNPOOLED)) {
  process.env.DATABASE_URL = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL_UNPOOLED;
}
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { transaction } = require("../lib/db");
async function migrate() {
  return transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(704041)");
    await c.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())",
    );
    for (const name of (await fs.readdir(path.join(__dirname, "../migrations")))
      .filter((n) => n.endsWith(".sql"))
      .sort()) {
      const sql = await fs.readFile(
          path.join(__dirname, "../migrations", name),
          "utf8",
        ),
        hash = createHash("sha256").update(sql).digest("hex");
      const { rows } = await c.query(
        "SELECT checksum FROM schema_migrations WHERE name=$1",
        [name],
      );
      if (rows.length) {
        if (rows[0].checksum !== hash)
          throw Error("Applied migration changed: " + name);
        continue;
      }
      await c.query(sql);
      await c.query(
        "INSERT INTO schema_migrations(name,checksum) VALUES($1,$2)",
        [name, hash],
      );
    }
  });
}
module.exports = { migrate };
if (require.main === module)
  migrate()
    .then(() => console.log("Migrations validated and applied."))
    .catch(() => {
      console.error(
        "Migration failed. Verify DATABASE_URL, connectivity, and migration checksums.",
      );
      process.exitCode = 1;
    })
    .finally(() => require("../lib/db").close());
