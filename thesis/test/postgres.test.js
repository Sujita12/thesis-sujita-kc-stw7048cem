const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
test(
  "standalone pg driver and migrations in a dedicated test database",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    const uri = new URL(process.env.TEST_DATABASE_URL);
    if (!decodeURIComponent(uri.pathname).endsWith("_test"))
      throw Error(
        "TEST_DATABASE_URL must name a dedicated database ending in _test.",
      );
    const { Pool } = require("pg");
    const schema = "policylens_test_" + randomUUID().replaceAll("-", "");
    const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
    let pool;
    try {
      await admin.query("CREATE SCHEMA " + schema);
      pool = new Pool({
        connectionString: process.env.TEST_DATABASE_URL,
        options: "-c search_path=" + schema,
      });
      require("../lib/db").setDatabase(pool);
      await require("../scripts/migrate").migrate();
      await require("../scripts/migrate").migrate();
      assert.equal(
        (await pool.query("SELECT count(*)::int AS n FROM schema_migrations"))
          .rows[0].n,
        12,
      );
      const { structure } = require("../lib/extraction"),
        { assess } = require("../lib/assessment"),
        store = require("../lib/store");
      const source = structure(
        [
          {
            page: null,
            text: "Access authorized privilege review is mandatory.",
          },
        ],
        randomUUID(),
      );
      const record = {
        id: randomUUID(),
        source,
        name: "test.txt",
        category: "Other",
        framework: "SOC 2",
        createdAt: new Date().toISOString(),
        methodId: "keyword",
        modelVersion: "0.1",
        datasetVersion: require("../lib/requirements").version,
      };
      await store.create(record, {
        fileType: "txt",
        fileSize: source.text.length,
        checksum: "test-only",
      });
      await store.complete(record.id, assess(source, ["SOC 2"], "Other"));
      const f = (await store.get(record.id)).results[0];
      await store.updateReview(record.id, f.id, {
        action: "override",
        finalClassification: "Absent",
        explanation: "Dedicated test review",
      });
      const loaded = await store.get(record.id);
      assert.equal(loaded.results[0].status, f.status);
      assert.equal(loaded.results[0].decision.finalClassification, "Absent");
    } finally {
      if (pool) await pool.end();
      await admin.query("DROP SCHEMA " + schema + " CASCADE");
      await admin.end();
    }
  },
);
