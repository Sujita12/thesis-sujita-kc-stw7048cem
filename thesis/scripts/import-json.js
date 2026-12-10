const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");
const store = require("../lib/store");
const { structure } = require("../lib/extraction");
async function importRecords() {
  const dir = path.resolve(process.env.POLICYLENS_DATA_DIR || "data");
  let imported = 0;
  for (const name of (await fs.readdir(dir)).filter((n) =>
    /^[a-f0-9-]{36}\.json$/i.test(n),
  )) {
    const r = JSON.parse(await fs.readFile(path.join(dir, name), "utf8"));
    if (!store.valid(r.id) || !r.source?.text || !Array.isArray(r.results))
      throw Error("Unsupported legacy record: " + name);
    if (await store.get(r.id)) continue;
    // Rebuild stable source sections only when the old format has no structured sections.
    r.source = r.source.sections?.length
      ? r.source
      : structure([{ page: null, text: r.source.text }], r.id);
    r.datasetVersion ||= "legacy-unversioned";
    r.modelVersion ||= "legacy-unversioned";
    r.methodId ||= "keyword";
    r.category ||= "Other";
    r.legacyImport = true;
    r.requirements = r.results.map((f) => ({
      ...f,
      frameworkVersion: f.frameworkVersion || "legacy",
      criteria: f.criteria || [],
      applicableCategories: f.applicableCategories || [],
    }));
    // Legacy sentence excerpts need their own exact sections rather than altered evidence.
    for (const f of r.results)
      for (const e of f.excerpts || []) {
        if (r.source.text.slice(e.start, e.end) !== e.text)
          throw Error("Legacy evidence mismatch: " + name);
        if (!e.sectionId) {
          e.sectionId =
            r.source.id +
            "-legacy-" +
            createHash("sha256")
              .update(e.start + ":" + e.end)
              .digest("hex")
              .slice(0, 16);
          if (!r.source.sections.some((s) => s.sectionId === e.sectionId))
            r.source.sections.push({
              ...e,
              sectionId: e.sectionId,
              page: e.page || null,
            });
        }
      }
    await store.create(r, {
      fileType: "legacy-extracted-text",
      fileSize: Buffer.byteLength(r.source.text),
      checksum: createHash("sha256").update(r.source.text).digest("hex"),
    });
    try {
      await store.complete(r.id, r.results);
    } catch (e) {
      await store.fail(r.id, "Legacy import failed; original JSON retained.");
      throw e;
    }
    imported++;
  }
  return imported;
}
module.exports = { importRecords };
if (require.main === module)
  importRecords()
    .then((n) =>
      console.log("Imported " + n + " records; original files retained."),
    )
    .catch((e) => {
      console.error("Import stopped:", e.message);
      process.exitCode = 1;
    })
    .finally(() => require("../lib/db").close());
