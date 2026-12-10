const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { PGlite } = require("@electric-sql/pglite");
const { adapter } = require("./db-helper.cjs");
const db = require("../lib/db");
test("isolated PostgreSQL engine: migrations, HTTP workflow, integrity, reload, failures and import", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "policylens-pg-"));
  process.env.POLICYLENS_STORAGE_DIR = path.join(dir, "files");
  process.env.POLICYLENS_DATA_DIR = path.join(dir, "legacy");
  await fs.mkdir(process.env.POLICYLENS_DATA_DIR);
  let engine = new PGlite(path.join(dir, "db"));
  db.setDatabase(adapter(engine));
  const { migrate } = require("../scripts/migrate");
  await migrate();
  await migrate();
  assert.equal(
    (
      await engine.query(
        "SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'public' AND rowsecurity",
      )
    ).rows[0].n,
    34,
  );
  assert.equal(
    (await engine.query("SELECT count(*)::int AS n FROM schema_migrations"))
      .rows[0].n,
    12,
  );
  const app = require("../server");
  app.locals.allowLegacyTestRequests=true;
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.on("listening", r));
  const url = "http://127.0.0.1:" + server.address().port;
  const call = async (p, options) => {
    const r = await fetch(url + p, options);
    return { status: r.status, data: await r.json() };
  };
  const form = (overrides = {}) => {
    const f = new FormData();
    for (const [k, v] of Object.entries({
      text: "Access is authorized and privilege review is required.\n\nIncident report response escalation is documented.",
      framework: "SOC 2",
      category: "Other",
      ...overrides,
    }))
      f.set(k, v);
    return f;
  };
  try {
    assert.equal((await call("/api/health")).status, 200);
    const fixtures = await call("/api/evaluations/development");
    assert.equal(fixtures.status,200);
    assert.equal(fixtures.data.rows.length,100);
    assert.equal(
      (
        await call("/api/analyze", {
          method: "POST",
          body: form({ framework: "bad" }),
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await call("/api/analyze", {
          method: "POST",
          body: form({ method: "semantic" }),
        })
      ).status,
      422,
    );
    assert.equal(
      (await call("/api/analyze", { method: "POST", body: form({ text: "" }) }))
        .status,
      400,
    );
    assert.equal(
      (
        await call("/api/analyze", {
          method: "POST",
          headers: { Origin: "https://evil.example" },
          body: form(),
        })
      ).status,
      403,
    );
    const created = await call("/api/analyze", {
      method: "POST",
      body: form(),
    });
    assert.equal(created.status, 200);
    const r = created.data;
    assert.equal(r.processingStatus, "completed");
    assert.equal(r.results.length, 8);
    assert.equal(
      (await engine.query("SELECT count(*)::int AS n FROM documents")).rows[0]
        .n,
      1,
    );
    const d = (await engine.query("SELECT * FROM documents")).rows[0];
    assert.equal(
      await fs.readFile(
        require("../lib/storage").resolve(d.storage_reference),
        "utf8",
      ),
      r.source.text,
    );
    for (const f of r.results)
      for (const e of f.excerpts)
        assert.equal(r.source.text.slice(e.start, e.end), e.text);
    const originalResponse = await fetch(url + "/api/assessments/" + r.id + "/source");
    assert.equal(originalResponse.status, 200);
    assert.equal(await originalResponse.text(), r.source.text);
    assert.equal(r.source.version,d.checksum);
    const f = r.results[0],
      endpoint = "/api/assessments/" + r.id + "/findings/" + f.id;
    const patch = (body) =>
      call(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    assert.equal(
      (
        await patch({
          action: "override",
          finalClassification: "Absent",
          explanation: "Human interpretation",
          notes: "Persist",
          followUp: true,
        })
      ).status,
      200,
    );
    assert.equal(
      (await patch({ action: "notes", notes: "Updated" })).status,
      200,
    );
    assert.equal(
      (await patch({ action: "notes", followUp: "false" })).status,
      400,
    );
    let loaded = (await call("/api/assessments/" + r.id)).data;
    assert.equal(loaded.results[0].status, f.status);
    assert.equal(loaded.results[0].decision.finalClassification, "Absent");
    assert.equal(
      (await engine.query("SELECT count(*)::int AS n FROM expert_reviews"))
        .rows[0].n,
      2,
    );
    assert.equal(
      (await call("/api/assessments/" + r.id + "/findings")).data.length,
      8,
    );
    assert.deepEqual(
      (await call(endpoint + "/evidence")).data,
      loaded.results[0].excerpts,
    );
    const {reviewSummary,...exported}=(await call("/api/assessments/" + r.id + "/export")).data;
    assert.deepEqual(exported,loaded);
    assert.equal(reviewSummary.applicable,8);
    for (const reviewStatus of ["Pending","Rejected","Needs Clarification","Approved"]) {
      const saved = await patch({reviewStatus,reviewerIdentifier:"analyst-1",notes:"Review transition",
        finalClassification:reviewStatus==="Approved"?"Insufficient Evidence":null,
        explanation:"Explicit independent rationale",evidenceAudit:reviewStatus==='Approved'?{citations:2,correct:1,claims:4,unsupported:1}:null,followUp:reviewStatus==="Needs Clarification"});
      assert.equal(saved.status,200,JSON.stringify(saved.data));
      assert.equal(saved.data.decision.status,reviewStatus);
    }
    const invalidAudit = await patch({reviewStatus:"Rejected",reviewerIdentifier:"analyst-1",
      evidenceAudit:{citations:1,correct:2,claims:4,unsupported:0}});
    assert.equal(invalidAudit.status,400);
    const reviewed = (await call("/api/assessments/" + r.id)).data.results[0];
    assert.equal(reviewed.status,f.status);
    assert.equal(reviewed.decision.finalClassification,"Insufficient Evidence");
    assert.equal(reviewed.decision.reviewerIdentifier,"analyst-1");
    assert.deepEqual(reviewed.decision.evidenceAudit,{citations:2,correct:1,claims:4,unsupported:1});
    assert.deepEqual(reviewed.reviewHistory.map(entry=>entry.status),["Approved","Needs Clarification","Rejected","Pending","Overridden","Overridden"]);
    await assert.rejects(
      engine.query(
        "UPDATE assessment_findings SET automated_classification='Absent'",
      ),
    );
    await assert.rejects(
      engine.query(
        "INSERT INTO finding_evidence VALUES('bad',$1,'missing','bad',0,3,'{}')",
        [r.id + ":" + f.id],
      ),
    );
    await db.close();
    engine = new PGlite(path.join(dir, "db"));
    db.setDatabase(adapter(engine));
    loaded = (await call("/api/assessments/" + r.id)).data;
    assert.equal(loaded.results[0].decision.notes, "Review transition");
    assert.equal((await call("/api/assessments")).data.length, 1);
    // Force the real analysis to fail after a persisted processing record.
    const store = require("../lib/store");
    const original = store.complete;
    store.complete = async () => {
      throw Error("injected analysis error");
    };
    assert.equal(
      (await call("/api/analyze", { method: "POST", body: form() })).status,
      503,
    );
    store.complete = original;
    const history = (await call("/api/assessments")).data;
    const failed = history.find((x) => x.processingStatus === "failed");
    assert.ok(failed);
    assert.equal(
      (await call("/api/assessments/" + failed.id + "/status")).data.status,
      "failed",
    );
    assert.equal(
      (await call("/api/assessments/" + failed.id)).data.results.length,
      0,
    );
    // Import an existing structured JSON record; reruns are idempotent.
    const { randomUUID } = require("node:crypto");
    const legacy = {
      ...r,
      id: randomUUID(),
      source: { ...r.source, id: randomUUID() },
    };
    legacy.source.sections = legacy.source.sections.map((s, i) => ({
      ...s,
      sectionId: legacy.source.id + "-" + i,
    }));
    legacy.results = legacy.results.map((f) => ({
      ...f,
      excerpts: f.excerpts.map((e) => ({
        ...e,
        sectionId: legacy.source.sections.find((s) => s.start === e.start)
          .sectionId,
      })),
    }));
    await fs.writeFile(
      path.join(process.env.POLICYLENS_DATA_DIR, legacy.id + ".json"),
      JSON.stringify(legacy),
    );
    assert.equal(await require("../scripts/import-json").importRecords(), 1);
    assert.equal(await require("../scripts/import-json").importRecords(), 0);
    assert.ok(
      await fs.stat(
        path.join(process.env.POLICYLENS_DATA_DIR, legacy.id + ".json"),
      ),
    );

    assert.throws(() => require("../lib/storage").resolve("../secret"));
    const uploaded = await call("/api/documents", {
      method: "POST",
      body: form(),
    });
    assert.equal(uploaded.status, 201);
    const reused = await call("/api/assessments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        documentId: uploaded.data.documentId,
        framework: "ISO 27001",
        category: "Access Control Policy",
      }),
    });
    assert.equal(reused.status, 200);
    assert.equal(reused.data.source.id, uploaded.data.documentId);
    assert.equal(reused.data.category, "Access Control Policy");
    assert.equal(
      (
        await call("/api/assessments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        })
      ).status,
      400,
    );
    const txt = new FormData();
    txt.set(
      "file",
      new Blob(["Access authorized privilege review is mandatory."], {
        type: "text/plain",
      }),
      "policy.txt",
    );
    txt.set("framework", "SOC 2");
    assert.equal(
      (await call("/api/analyze", { method: "POST", body: txt })).status,
      200,
    );
    const checksum = (
      await engine.query(
        "SELECT checksum FROM schema_migrations WHERE name='001_initial.sql'",
      )
    ).rows[0].checksum;
    await engine.query(
      "UPDATE schema_migrations SET checksum='changed' WHERE name='001_initial.sql'",
    );
    await assert.rejects(migrate(), /Applied migration changed/);
    await engine.query(
      "UPDATE schema_migrations SET checksum=$1 WHERE name='001_initial.sql'",
      [checksum],
    );
    await migrate();

    const gemini = require("../lib/gemini"),
      oldRequest = gemini.request,
      oldKey = process.env.GEMINI_API_KEY;
    try {
      delete process.env.GEMINI_API_KEY;
      assert.equal(
        (
          await call("/api/analyze", {
            method: "POST",
            body: form({ method: "gemini" }),
          })
        ).status,
        503,
      );
      process.env.GEMINI_API_KEY = "test-only-key";
      gemini.request = async ({ input }) => ({
        model: "test-resolved-model",
        id: "test-request-id",
        usage: { promptTokenCount: 20 },
        value: {
          findings: input.requirements.map((r) => ({
            id: r.id,
            classification: r.id.endsWith("001") ? "Present" : "Insufficient Evidence",
            criteria: r.criteria.map(c=>({
              id:c.id,status:r.id.endsWith("001")?"Supported":"Unverified",
              evidence:r.id.endsWith("001")?[{
                sectionId:input.sections[0].sectionId,quote:input.sections[0].text,relationship:"Supports",
              }]:[],
            })),
          })),
        },
      });
      const aiResponse = await call("/api/analyze", {
        method: "POST",
        body: form({ method: "gemini" }),
      });
      assert.equal(aiResponse.status, 200);
      const aiRecord = aiResponse.data;
      assert.equal(aiRecord.datasetVersion, "research-ai-rubric-1.1");
      assert.equal(aiRecord.modelVersion, "test-resolved-model");
      assert.equal(
        aiRecord.results[0].analysisMetadata.responseId,
        "test-request-id",
      );
      assert.ok(aiRecord.results[0].excerpts[0].aiQuotes.length);
      const aiReview = await call(
        "/api/assessments/" +
          aiRecord.id +
          "/findings/" +
          aiRecord.results[0].id,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "override",
            finalClassification: "Partial",
            explanation: "Expert disagrees",
          }),
        },
      );
      assert.equal(aiReview.status, 200);
      assert.equal(aiReview.data.status, "Present");
      const exported = (
        await call("/api/assessments/" + aiRecord.id + "/export")
      ).data;
      assert.equal(exported.results[0].decision.finalClassification, "Partial");
      assert.equal(exported.results[0].status, "Present");
      const criterion = exported.results[0].criterionAssessments[0];
      assert.equal(criterion.evidence[0].documentName, aiRecord.name);
      const criterionPath = "/api/assessments/"+aiRecord.id+"/findings/"+exported.results[0].id+
        "/criteria/"+criterion.id;
      const saveCriterion = (status,reason,path=criterionPath) => call(path,{
        method:"PATCH",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({status,reason,reviewerIdentifier:"analyst-criteria"}),
      });
      assert.equal((await saveCriterion("Unverified","")).status,400);
      assert.equal((await saveCriterion("Unverified","No evidence.",criterionPath+"-missing")).status,404);
      assert.equal((await saveCriterion("Unverified","This approval text leaves this criterion open.")).status,200);
      assert.equal((await saveCriterion("Supported","Re-evaluated the existing approval text.")).status,200);
      const refreshed = (await call("/api/assessments/"+aiRecord.id)).data.results[0];
      assert.equal(refreshed.status,"Present");
      assert.equal(refreshed.decision.finalClassification,"Partial");
      assert.equal(refreshed.analystCriterionClassification,"Present");
      const history = refreshed.criterionAssessments[0].reviewHistory;
      assert.deepEqual(history.map(entry=>entry.status),["Supported","Unverified"]);
      assert.ok(history.every(entry=>entry.timestamp && entry.reviewerIdentifier==="analyst-criteria" && entry.originalStatus==="Supported"));
      await assert.rejects(engine.query("UPDATE criterion_reviews SET reason='changed'"),/immutable/);

      // Hold the provider response: real progress must arrive before analysis finishes.
      const successfulRequest = gemini.request;
      let releaseProvider,
        providerFinished = false;
      const gate = new Promise((resolve) => (releaseProvider = resolve));
      gemini.request = async (args) => {
        await gate;
        providerFinished = true;
        return successfulRequest(args);
      };
      const streamed = await fetch(url + "/api/analyze", {
        method: "POST",
        headers: { Accept: "application/x-ndjson" },
        body: form({ method: "gemini" }),
      });
      assert.match(
        streamed.headers.get("content-type"),
        /application\/x-ndjson/,
      );
      const received = [],
        reader = streamed.body.getReader(),
        decoder = new TextDecoder();
      let buffer = "",
        released = false;
      try {
        for (;;) {
          const part = await reader.read();
          if (part.done) break;
          buffer += decoder.decode(part.value, { stream: true });
          let newline;
          while ((newline = buffer.indexOf("\n")) >= 0) {
            const event = JSON.parse(buffer.slice(0, newline));
            buffer = buffer.slice(newline + 1);
            received.push(event);
            if (event.stage === "auditing" && !released) {
              assert.equal(providerFinished, false);
              assert.equal(event.requirements.length, 8);
              assert.ok(
                event.requirements.some((r) => r.title === "Access governance"),
              );
              released = true;
              releaseProvider();
            }
          }
        }
      } finally {
        releaseProvider();
        reader.releaseLock();
      }
      assert.ok(released);
      assert.equal(received.at(-1).type, "result");
      const phases = received
        .filter((e) => e.type === "progress")
        .map((e) => e.stage);
      for (const stage of [
        "extracting",
        "saving_document",
        "auditing",
        "verifying",
        "saving_findings",
        "completed",
      ])
        assert.ok(phases.includes(stage));
      const checks = received.filter((e) => e.validatedRequirementId);
      assert.deepEqual(
        checks.map((e) => e.validated),
        [1, 2, 3, 4, 5, 6, 7, 8],
      );
      const streamedId = received.at(-1).record.id;
      assert.equal(
        (await call("/api/assessments/" + streamedId + "/status")).data.status,
        "completed",
      );
      gemini.request = async () => ({
        value: { findings: [] },
        model: "test-model",
      });
      const invalid = await call("/api/analyze", {
        method: "POST",
        body: form({ method: "gemini" }),
      });
      assert.equal(invalid.status, 200);
      assert.equal(invalid.data.processingStatus, 'partial');
      assert.ok(invalid.data.results.every(f=>f.evidenceVerification.status==='failed'));
      const partialStream=await fetch(url+'/api/analyze',{method:'POST',headers:{Accept:'application/x-ndjson'},body:form({method:'gemini'})});
      const partialEvents=(await partialStream.text()).trim().split('\n').map(JSON.parse);
      assert.equal(partialEvents.at(-1).type,'result');
      assert.equal(partialEvents.at(-1).record.processingStatus,'partial');
      const reloaded=(await call('/api/assessments/'+invalid.data.id)).data;
      assert.equal(reloaded.verificationSummary.failed,reloaded.results.length);
      assert.ok(reloaded.results.every(f=>f.status==='Not Assessed' && f.evidenceVerification.attempts===2));
      assert.ok(reloaded.results.every(f=>f.archivedCriterionAssessments===false));
      const {automated}=require("../public/review-summary").assessmentSummary(reloaded);
      assert.deepEqual(automated.filter(([,count])=>count),[["Evidence Verification Failed",reloaded.results.length]]);
    } finally {
      gemini.request = oldRequest;
      if (oldKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = oldKey;
    }
    const configured = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    assert.equal((await call("/api/health")).status, 503);
    process.env.DATABASE_URL = configured;
  } finally {
    await new Promise((r) => server.close(r));
    await db.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});
