const express = require("express");
const multer = require("multer");
const path = require("node:path");
const fs = require("node:fs/promises");
const { randomUUID, createHash } = require("node:crypto");
const store = require("./lib/store");
const storage = require("./lib/storage");
const { assess } = require("./lib/assessment");
const { extract } = require("./lib/extraction");
const { requirements, version } = require("./lib/requirements");
const gemini = require("./lib/gemini");
const ai = require("./lib/ai-assessment");
const { rubric, version: aiDatasetVersion } = require("./lib/ai-rubric");
const { createProgress } = require("./lib/progress");
const policyScope = require("./lib/policy-scope");
const workspaceAuth = require('./lib/workspace-auth');
const app = express();
app.use(/^\/api\/assessments\/[^/]+\/findings\/[^/]+\/analyst-review$/,express.json({limit:"512kb"}));
app.use(express.json({ limit: "64kb" }));
app.use(express.static(path.join(__dirname, "public")));
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (
    ["POST", "PATCH", "DELETE"].includes(req.method) &&
    req.headers.origin &&
    req.headers.origin !== (process.env.POLICYLENS_PUBLIC_ORIGIN || req.protocol + "://" + req.headers.host)
  )
    return res
      .status(403)
      .json({ error: "Cross-origin writes are forbidden." });
  next();
});
app.use("/api/auth",workspaceAuth.auth);
app.use("/api", (req,res,next)=>req.path==="/health"?next():workspaceAuth.authenticate(req,res,next));
app.use("/api/organization",require("./lib/organization-routes").router);
app.use("/api/work",require("./lib/work-routes"));
app.use("/api", (req,res,next)=>{
  if(req.path==="/health" || !req.actor) return next();
  workspaceAuth.requireRole(req,req.method==="GET"?workspaceAuth.readers:workspaceAuth.managers);
  next();
});
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10485760, fieldSize: 2097152, files: 1, fields: 8 },
});
app.post('/api/detect-policy', upload.single('file'), async (req,res,next)=>{try{const source=await extract(req.file,req.body.text,randomUUID());res.json(policyScope.detect(source.text,req.file?.originalname || ''));}catch(e){e.status=400;next(e);}});
function assessScoped(source, reqs) {
 return reqs.map(r=>{
  const eligible=r.applicability.status==='In Scope';
  const excerpts=eligible?source.sections.map(s=>({...s,matched:r.terms.filter(t=>s.text.toLowerCase().includes(t))})).filter(s=>s.matched.length):[];
  const matched=[...new Set(excerpts.flatMap(e=>e.matched))];
  return {...r,status:!eligible?'Not Assessed':matched.length>=3?'Present':matched.length?'Partial':'Insufficient Evidence',explanation:eligible?'Lexical screening only; does not resolve optional obligations, shared-account exceptions, or revocation deadline adequacy. Use AI review and analyst validation.':r.applicability.reason,excerpts,matched,gaps:r.terms.filter(t=>!matched.includes(t)),evaluationMethod:'keyword-scoped-v2',decision:{status:'Pending',finalClassification:null,notes:'',explanation:'',followUp:false,timestamp:null}};
 });
}
app.get("/api/requirements", (req, res) =>
  res.json(
    req.query.method === "gemini"
      ? { version: aiDatasetVersion, requirements: rubric }
      : { version, requirements },
  ),
);
app.get("/api/methods", (req, res) =>
  res.json([
    { id: "keyword", available: true, version: "0.2" },
    {
      id: "gemini",
      label: "Gemini AI review",
      available: gemini.config().available,
      model: gemini.config().model,
      datasetVersion: aiDatasetVersion,
      reason: gemini.config().available
        ? null
        : "Set GEMINI_API_KEY on the server.",
      sendsPolicyText: true,
    },
    {
      id: "semantic",
      available: false,
      reason: "Embedding model not installed",
    },
    {
      id: "transformer",
      available: false,
      reason: "Classification model not installed",
    },
  ]),
);
app.get("/api/health", async (req, res, next) => {
  try {
    const {rows:[state]}=await require("./lib/db").database().query("SELECT to_regclass('organizations') IS NOT NULL AND to_regclass('work_findings') IS NOT NULL AND to_regclass('analyst_reviews') IS NOT NULL AS ready");
    if(!state.ready) return res.status(503).json({error:"Apply the PolicyLens workspace migrations before starting the application."});
    res.json({ database: "connected" });
  } catch (e) {
    next(e);
  }
});
app.use('/api/benchmarks',require('./lib/benchmark-routes'));
app.get("/api/evaluations/development", (req, res) => res.json(require("./lib/development-benchmark").runDevelopmentBenchmark()));
app.get('/api/evaluations',async(req,res)=>{const {rows}=await require('./lib/db').database().query('SELECT id,dataset_name,created_at,ai_assessment_id,keyword_assessment_id FROM evaluation_runs ORDER BY created_at DESC');res.json(rows);});
app.get('/api/evaluations/:id',async(req,res)=>{if(!store.valid(req.params.id))return res.status(400).json({error:'Invalid evaluation ID.'});const {rows}=await require('./lib/db').database().query('SELECT id,snapshot FROM evaluation_runs WHERE id=$1',[req.params.id]);if(!rows.length)return res.status(404).json({error:'Evaluation not found.'});res.json({id:rows[0].id,...rows[0].snapshot});});
app.post('/api/evaluations',async(req,res)=>{
 if(!store.valid(req.body?.assessmentId)||typeof req.body.dataset!=='string'||!req.body.dataset.trim()||req.body.dataset.length>200)return res.status(400).json({error:'Select an AI assessment and name the evaluation dataset.'});
 const aiRecord=await store.get(req.body.assessmentId);
 if(!aiRecord||aiRecord.methodId!=='gemini'||!['completed','partial'].includes(aiRecord.processingStatus))return res.status(400).json({error:'Open a completed or partial Gemini assessment.'});
 const baseline={...aiRecord,id:randomUUID(),createdAt:new Date().toISOString(),methodId:'keyword',method:'Keyword baseline on frozen checklist',modelVersion:'keyword-scoped-v2',requirements:aiRecord.results.map(r=>Object.fromEntries(["id","title","description","framework","frameworkVersion","terms","criteria","source","applicability","applicableCategories"].map(k=>[k,r[k]]))),parameters:{presentKeywordThreshold:3,partialKeywordThreshold:1},analysisMetadata:{method:'keyword',checklistSourceAssessmentId:aiRecord.id},validationSourceAssessmentId:aiRecord.id};
 delete baseline.validationRun;delete baseline.verificationSummary;
 await store.create(baseline,{existing:true});
 try{await store.complete(baseline.id,assessScoped(aiRecord.source,baseline.requirements.map(r=>({...r,applicability:r.applicability||{status:r.status==='Not Assessed'?'Out of Scope':'In Scope',reason:'Original assessed scope'}}))));}catch(e){await store.fail(baseline.id,'Keyword evaluation failed.');throw e;}
 const keyword=await store.get(baseline.id),snapshot=require('./lib/validation').compare(aiRecord,keyword,req.body.dataset.trim()),id=randomUUID();
 await require('./lib/db').database().query('INSERT INTO evaluation_runs(id,ai_assessment_id,keyword_assessment_id,dataset_name,snapshot) VALUES($1,$2,$3,$4,$5)',[id,aiRecord.id,keyword.id,req.body.dataset.trim(),JSON.stringify(snapshot)]);
 res.status(201).json({id,...snapshot});
});
app.get("/api/assessments", async (req, res) => res.json(await store.list()));
async function record(req, res) {
  const r = await store.get(req.params.id);
  if (!r) {
    res.status(404).json({ error: "Assessment not found." });
    return null;
  }
  return r;
}
app.get("/api/assessments/:id", async (req, res) => {
  const r = await record(req, res);
  if (r) res.json(r);
});
app.get("/api/assessments/:id/status", async (req, res) => {
  const r = await record(req, res);
  if (r)
    res.json({
      id: r.id,
      status: r.processingStatus,
      error: r.error,
      completedAt: r.completedAt,
    });
});
app.get("/api/assessments/:id/findings", async (req, res) => {
  const r = await record(req, res);
  if (r) res.json(r.results);
});
app.get("/api/assessments/:id/findings/:finding/evidence", async (req, res) => {
  const r = await record(req, res);
  if (!r) return;
  const f = r.results.find((f) => f.id === req.params.finding);
  f
    ? res.json(f.excerpts)
    : res.status(404).json({ error: "Finding not found." });
});
app.get("/api/assessments/:id/source", async (req, res) => {
  const document = await store.originalDocument(req.params.id);
  const unavailable = () => res.status(404).json({error: "Original file unavailable. Use the extracted source context."});
  if (!document?.storage_reference) return unavailable();
  const buffer = await fs.readFile(storage.resolve(document.storage_reference)).catch(error => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (!buffer || createHash("sha256").update(buffer).digest("hex") !== document.checksum)
    return unavailable();
  res.set("X-Content-Type-Options", "nosniff");
  res.type(document.file_type === "pdf" ? "application/pdf" : "text/plain");
  res.send(buffer);
});
app.get("/api/assessments/:id/export", async (req, res) => {
  const r = await record(req, res);
  if (r) res.attachment("policy-assessment-" + r.id + ".json").json({
    ...r,reviewSummary:require("./public/review-summary").assessmentSummary(r),
  });
});
app.post("/api/assessments/:id/findings/:finding/analyst-review", async (req,res) => {
  const finding = await store.saveAnalystReview(req.params.id,req.params.finding,req.body);
  if (!finding) return res.status(404).json({error:"Finding not found."});
  res.status(201).json(finding);
});
app.patch("/api/assessments/:id/findings/:finding/criteria/:criterion", async (req,res) => {
  const finding = await store.updateCriterionReview(req.params.id,req.params.finding,req.params.criterion,req.actor?{...req.body,reviewerIdentifier:req.actor.email}:req.body);
  if (!finding) return res.status(404).json({error:"Criterion not found."});
  res.json(finding);
});
app.patch("/api/assessments/:id/findings/:finding", async (req, res) => {
  const b = req.body;
  if (
    !b ||
    typeof b !== "object" ||
    Array.isArray(b) ||
    Object.keys(b).some(
      (k) =>
        ![
          "action",
          "finalClassification",
          "notes",
          "explanation",
          "followUp",
          "reviewStatus",
          "reviewerIdentifier",
          "evidenceAudit",
        ].includes(k),
    ) ||
    ["notes", "explanation"].some(
      (k) =>
        b[k] !== undefined && (typeof b[k] !== "string" || b[k].length > 10000),
    ) ||
    (b.evidenceAudit != null && (typeof b.evidenceAudit !== "object" || Array.isArray(b.evidenceAudit))) ||
    (b.followUp !== undefined && typeof b.followUp !== "boolean") ||
    ["reviewStatus", "reviewerIdentifier"].some(k => b[k] !== undefined && typeof b[k] !== "string")
  )
    return res.status(400).json({ error: "Invalid review input." });
  const updated = await store.updateReview(
    req.params.id,
    req.params.finding,
    req.actor?{...b,reviewerIdentifier:req.actor.email}:b,
  );
  updated
    ? res.json(updated)
    : res.status(404).json({ error: "Finding not found." });
});
async function analyze(req, res, next) {
  const progress = createProgress(req, res);
  const update = (data) => progress.send(data);
  let saved,
    created = false,
    id = randomUUID();
  try {
    if (
      !req.body ||
      typeof req.body !== "object" ||
      ["method", "framework", "category", "text", "documentId"].some(
        (k) => req.body[k] !== undefined && typeof req.body[k] !== "string",
      )
    )
      return res.status(400).json({ error: "Invalid assessment input." });
    const method = req.body.method || "keyword";
    if (!["keyword", "gemini"].includes(method))
      return res.status(422).json({
        error:
          "Requested method unavailable. Semantic and transformer models are not installed.",
      });
    const aiConfig = method === "gemini" ? gemini.config() : null;
    if (aiConfig && !aiConfig.available)
      return res.status(503).json({
        error: "Gemini is not configured. Set GEMINI_API_KEY on the server.",
        code: "AI_NOT_CONFIGURED",
      });
    const frameworks =
      req.body.framework === "Both frameworks"
        ? ["ISO 27001", "SOC 2"]
        : [req.body.framework];
    if (!frameworks.every((f) => ["ISO 27001", "SOC 2"].includes(f)))
      return res.status(400).json({ error: "Invalid framework." });
    let category = req.body.category || "Other";
    if (
      !policyScope.categories.includes(category) && category !== "auto"
    )
      return res.status(400).json({ error: "Invalid category." });
    if (
      req.file &&
      !(
        /\.txt$/i.test(req.file.originalname)
          ? ["text/plain", "application/octet-stream"]
          : ["application/pdf", "application/octet-stream"]
      ).includes(req.file.mimetype)
    )
      return res.status(400).json({ error: "Invalid MIME type." });
    update({
      stage: "extracting",
      message: "Validating the document and extracting policy text.",
    });
    let source, existing;
    if (req.body.documentId) {
      existing = await store.getDocument(req.body.documentId);
      if (!existing)
        throw Object.assign(Error("Document not found."), {
          status: 404,
          publicMessage: "Document not found.",
        });
      source = existing.source;
    } else
      try {
        source = await extract(req.file, req.body.text, randomUUID());
      } catch (e) {
        e.status = 400;
        throw e;
      }
    const detectedPolicy = policyScope.detect(source.text, existing?.name || req.file?.originalname || "");
    if (category === "auto") category = detectedPolicy.category;
    const assessmentMode = req.body.assessmentMode;
    if (assessmentMode && !["policy-specific", "full-framework"].includes(assessmentMode)) throw Object.assign(Error("Invalid assessment mode."), {status:400});
    if(req.actor && frameworks.some(framework=>!req.actor.frameworks.includes(framework)))
      throw workspaceAuth.fail(403,"A selected framework is disabled for this organization.");
    const scopedRequirements = assessmentMode ? policyScope.plan(source, frameworks, category, assessmentMode) : null;
    const aiPlan =
      method === "gemini" ? ai.prepare(source, frameworks, category, scopedRequirements) : null;
    await require("./lib/db").database().query("SELECT 1");
    const type = req.file
      ? /\.pdf$/i.test(req.file.originalname)
        ? "pdf"
        : "txt"
      : "txt";
    update({
      stage: "saving_document",
      message: "Saving the original policy and extracted source sections.",
    });
    saved = existing
      ? { existing: true }
      : await storage.put(req.file?.buffer || Buffer.from(source.text), type);
    const r = {
      id,
      name: (existing?.name || req.file?.originalname || "Pasted policy")
        .replace(/[\\/\x00-\x1f]/g, "_")
        .slice(0, 255),
      category,
      ...(scopedRequirements ? {detectedPolicyType:detectedPolicy.category,policyDetection:detectedPolicy,selectedPolicyType:category,assessmentMode,applicabilityVersion:policyScope.version,applicableRequirementIds:scopedRequirements.filter(r=>r.applicability.status==='In Scope').map(r=>r.id),applicabilityDecisions:scopedRequirements.map(r=>({id:r.id,...r.applicability})),requirements:scopedRequirements} : {}),
      framework: frameworks.join(" + "),
      createdAt: new Date().toISOString(),
      method:
        method === "gemini"
          ? "Gemini AI review (" + aiConfig.model + ")"
          : "Keyword baseline v0.1",
      scope:
        method === "gemini"
          ? "AI interpretation of an original research rubric; requires expert review and is not a compliance verdict."
          : "Illustrative keyword topic coverage only; not a compliance verdict.",
      source,
      methodId: method,
      modelVersion: aiConfig?.model || (scopedRequirements ? "keyword-scoped-v2" : "0.2"),
      datasetVersion: scopedRequirements ? policyScope.version + "-" + method : method === "gemini" ? aiDatasetVersion : version,
      ...(method === "gemini"
        ? {
            requirements: scopedRequirements || rubric,
            analysisMetadata: {
              provider: "gemini",
              requestedModel: aiConfig.model,
              promptVersion: ai.promptVersion,
              promptHash: aiPlan.promptHash,
              sourceHash: aiPlan.sourceHash,
              rubricHash: aiPlan.rubricHash,
            },
          }
        : {}),
      parameters:
        method === "gemini"
          ? {
              provider: "gemini",
              promptVersion: ai.promptVersion,
              maxSourceCharacters: 120000,
              maxSections: 400,
              maxOutputTokens: 16000,
              timeoutMs: aiConfig.timeoutMs,
              thinkingLevel: aiConfig.thinkingLevel || "provider-default",
            }
          : { presentKeywordThreshold: 3, partialKeywordThreshold: 1 },
    };
    await store.create(r, saved);
    created = true;
    try {
      if (method === "keyword")
        update({
          stage: "auditing",
          message: "Auditing keyword coverage in the selected topics.",
          requirements: (scopedRequirements || requirements)
            .filter(
              (r) =>
                frameworks.includes(r.framework) &&
                r.applicableCategories.includes(category),
            )
            .map(({ id, title, framework }) => ({ id, title, framework })),
        });
      const findings =
        method === "gemini"
          ? await ai.analyzeAI(
              source,
              frameworks,
              category,
              gemini.request,
              aiConfig,
              update,
              scopedRequirements,
            )
          : scopedRequirements ? assessScoped(source, scopedRequirements) : assess(source, frameworks, category, method);
      update({
        stage: "saving_findings",
        message:
          "Evidence checks passed. Saving findings and model metadata to the database.",
        assessmentId: id,
      });
      if (scopedRequirements) for (const f of findings) {
        f.applicability = scopedRequirements.find(r=>r.id===f.id).applicability;
        f.originalModelPrediction = f.applicability.status === "In Scope"
          ? (f.originalModelPrediction ?? (f.evidenceVerification?.status === "failed" ? null : f.status)) : null;
        if (f.applicability.status !== 'In Scope') { f.status='Not Assessed'; f.explanation=f.applicability.reason; f.excerpts=[]; }
      }
      await store.complete(id, findings);
    } catch (e) {
      await store.fail(
        id,
        e.publicMessage || "Analysis failed; inspect server diagnostics.",
      );
      throw e;
    }
    const completed = await store.get(id);
    update({
      stage: "completed",
      message: "Assessment saved. Opening results.",
      assessmentId: id,
    });
    progress.finish(completed);
  } catch (e) {
    if (saved?.storageReference && !created)
      await storage.remove(saved.storageReference);
    if (!progress.fail(e)) next(e);
  }
}
app.post("/api/documents", upload.single("file"), async (req, res, next) => {
  let saved;
  try {
    if (!req.file && !req.body?.text)
      return res
        .status(400)
        .json({ error: "Provide a document or policy text." });
    if (
      req.file &&
      !(
        /\.txt$/i.test(req.file.originalname)
          ? ["text/plain", "application/octet-stream"]
          : ["application/pdf", "application/octet-stream"]
      ).includes(req.file.mimetype)
    )
      return res.status(400).json({ error: "Invalid MIME type." });
    let source;
    try {
      source = await extract(req.file, req.body.text, randomUUID());
    } catch (e) {
      e.status = 400;
      throw e;
    }
    saved = await storage.put(
      req.file?.buffer || Buffer.from(source.text),
      req.file && /\.pdf$/i.test(req.file.originalname) ? "pdf" : "txt",
    );
    const doc = {
      source,
      name: (req.file?.originalname || "Pasted policy")
        .replace(/[\\/\x00-\x1f]/g, "_")
        .slice(0, 255),
      category: "Other",
    };
    await store.saveDocument(doc, saved);
    res.status(201).json({
      documentId: source.id,
      name: doc.name,
      extractionStatus: "completed",
    });
  } catch (e) {
    if (saved) await storage.remove(saved.storageReference);
    next(e);
  }
});
app.post(["/api/analyze", "/api/assessments"], upload.single("file"), analyze);
app.use((err, req, res, next) => {
  const status = err.status || (err instanceof multer.MulterError ? 400 : err.code==="23505"?409:503);
  res.status(status).json({
    error: err.publicMessage
      ? err.publicMessage
      : err.code==="23505" && !err.status
        ? "A record with these details already exists."
      : status === 400 || status === 422
        ? err.message
        : !process.env.DATABASE_URL
          ? "DATABASE_URL is not configured. See README for PostgreSQL setup."
          : "Database or storage operation failed. Verify server configuration.",
    code: err.code?.startsWith("AI_")
      ? err.code
      : status === 503
        ? "SERVICE_UNAVAILABLE"
        : "INVALID_REQUEST",
  });
});
if (require.main === module)
  app.listen(Number(process.env.PORT) || 3000, "127.0.0.1", () =>
    console.log("PolicyLens: http://localhost:" + (process.env.PORT || 3000)),
  );
module.exports = app;
