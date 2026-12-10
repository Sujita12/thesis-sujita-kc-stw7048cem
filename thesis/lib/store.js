const { randomUUID } = require("node:crypto");
const { database, transaction, identity } = require("./db");
const { review } = require("./assessment");
const {statuses, classify, describe, sourceEvidence} = require("./criteria");
const {completionIssue,verifiedCriterion} = require("../public/review-summary");
const { requirements, version } = require("./requirements");
const json = (v) => JSON.stringify(v);
const valid = (id) =>
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id);
async function event(c, id, type, data = {}) {
  await c.query(
    "INSERT INTO assessment_events(id,assessment_id,event_type,metadata) VALUES($1,$2,$3,$4)",
    [randomUUID(), id, type, json(identity()?.userId?{...data,actorId:identity().userId}:data)],
  );
}
async function seed(c, reqs = requirements, dataset = version) {
  for (const r of reqs) {
    const fid = r.framework + "@" + (r.frameworkVersion || "legacy");
    await c.query(
      "INSERT INTO frameworks VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
      [fid, r.framework, r.frameworkVersion || "legacy", json(r.source || {})],
    );
    await c.query(
      "INSERT INTO framework_requirements VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING",
      [
        dataset + ":" + r.id,
        fid,
        r.id,
        r.title,
        r.description || "",
        json(r.criteria || []),
        json(r.applicableCategories || []),
        dataset,
        json(r),
      ],
    );
  }
}
async function insertDocument(c, record, document) {
  await c.query(
    "INSERT INTO documents(id,original_filename,file_type,file_size,checksum,storage_reference,extraction_status,category,extracted_text) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [
      record.source.id,
      record.name,
      document.fileType,
      document.fileSize,
      document.checksum,
      document.storageReference || null,
      "completed",
      record.category,
      record.source.text,
    ],
  );
  for (const [i, s] of record.source.sections.entries()) {
    if (record.source.text.slice(s.start, s.end) !== s.text)
      throw Error("Section source mismatch");
    await c.query(
      "INSERT INTO document_sections VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        s.sectionId,
        record.source.id,
        s.section || null,
        s.page,
        s.text,
        s.start,
        s.end,
        i,
      ],
    );
  }
}
async function saveDocument(record, document) {
  return transaction((c) => insertDocument(c, record, document));
}
async function getDocument(id) {
  if (!valid(id)) return null;
  const {
    rows: [d],
  } = await database().query("SELECT * FROM documents WHERE id=$1", [id]);
  if (!d) return null;
  const { rows: ss } = await database().query(
    "SELECT * FROM document_sections WHERE document_id=$1 ORDER BY sequence",
    [id],
  );
  return {
    name: d.original_filename,
    category: d.category,
    source: {
      id: d.id,
      text: d.extracted_text,
      sections: ss.map((s) => ({
        sectionId: s.id,
        sourceId: d.id,
        documentId: d.id,
        section: s.heading,
        page: s.page,
        text: s.text,
        start: s.start_offset,
        end: s.end_offset,
      })),
    },
  };
}
async function originalDocument(assessmentId) {
  if (!valid(assessmentId)) return null;
  const {rows: [document]} = await database().query(
    "SELECT d.original_filename,d.file_type,d.checksum,d.storage_reference FROM documents d JOIN assessments a ON a.document_id=d.id WHERE a.id=$1",
    [assessmentId],
  );
  return document;
}
async function create(record, document) {
  return transaction(async (c) => {
    await seed(c, record.requirements || requirements, record.datasetVersion);
    if (!document.existing) await insertDocument(c, record, document);
    const { source, results, requirements: ignored, ...metadata } = record;
    await c.query(
      "INSERT INTO assessments VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
      [
        record.id,
        source.id,
        record.methodId || "keyword",
        record.modelVersion || "legacy",
        record.datasetVersion,
        "processing",
        record.createdAt,
        null,
        null,
        json(metadata),
      ],
    );
    for (const framework of new Set(
      (record.requirements || requirements)
        .filter((r) => record.framework.includes(r.framework))
        .map((r) => r.framework + "@" + (r.frameworkVersion || "legacy")),
    ))
      await c.query("INSERT INTO assessment_frameworks VALUES($1,$2)", [
        record.id,
        framework,
      ]);
    await event(c, record.id, "created", {
      checksum: document.checksum,
      legacy: !!record.legacyImport,
    });
  });
}
async function insertReview(c, recordId, finding, decision) {
  const {rows:[saved]} = await c.query(
    "INSERT INTO expert_reviews(id,finding_id,original_classification,expert_classification,review_status,reviewer_identifier,notes,explanation,follow_up,reviewed_at,evidence_audit) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *",
    [
      randomUUID(),
      recordId + ":" + finding.id,
      finding.status,
      decision.finalClassification,
      decision.status,
      decision.reviewerIdentifier || null,
      decision.notes || "",
      decision.explanation || "",
      !!decision.followUp,
      decision.timestamp || new Date().toISOString(),
      decision.evidenceAudit ? json(decision.evidenceAudit) : null,
    ],
  );
  return reviewEntry(saved);
}
async function complete(id, findings) {
  return transaction(async (c) => {
    const {
      rows: [a],
    } = await c.query(
      "SELECT * FROM assessments WHERE id=$1 AND processing_status='processing' FOR UPDATE",
      [id],
    );
    if (!a) throw Error("Assessment is not processing");
    for (const f of findings) {
      const fid = id + ":" + f.id;
      const { decision, excerpts, ...metadata } = f;
      await c.query(
        "INSERT INTO assessment_findings VALUES($1,$2,$3,$4,$5,$6,$7)",
        [
          fid,
          id,
          a.dataset_version + ":" + f.id,
          f.id,
          f.status,
          f.explanation,
          json(metadata),
        ],
      );
      for (const [i, e] of excerpts.entries()) {
        const {
          rows: [s],
        } = await c.query(
          "SELECT * FROM document_sections WHERE id=$1 AND document_id=$2",
          [e.sectionId, a.document_id],
        );
        if (
          !s ||
          s.text !== e.text ||
          s.start_offset !== e.start ||
          s.end_offset !== e.end
        )
          throw Error("Evidence source mismatch");
        for (const q of e.aiQuotes || [])
          if (
            !Number.isInteger(q.start) ||
            !Number.isInteger(q.end) ||
            q.start < s.start_offset ||
            q.end > s.end_offset ||
            q.end <= q.start ||
            s.text.slice(q.start - s.start_offset, q.end - s.start_offset) !==
              q.text
          )
            throw Error("AI quote source mismatch");
        await c.query(
          "INSERT INTO finding_evidence VALUES($1,$2,$3,$4,$5,$6,$7)",
          [fid + ":" + i, fid, e.sectionId, e.text, e.start, e.end, json(e)],
        );
      }
      if (decision?.timestamp) await insertReview(c, id, f, decision);
    }
    const verificationFailed = findings.filter(f=>f.evidenceVerification?.status==='failed').length;
    const verificationSummary = {successfullyAssessed:findings.filter(f=>f.evidenceVerification?.status==='verified' || (!f.evidenceVerification && f.status!=='Not Assessed')).length,failed:verificationFailed,applicable:findings.filter(f=>!f.applicability || f.applicability.status==='In Scope').length};
    await c.query("UPDATE assessments SET processing_status=$2,completed_at=now(),metadata=metadata || $3::jsonb WHERE id=$1",[id,verificationFailed?'partial':'completed',json({verificationSummary})]);
    const provenance = findings[0]?.analysisMetadata;
    if (provenance) {
      await c.query(
        "UPDATE assessments SET model_version=$2,metadata=metadata || $3::jsonb WHERE id=$1",
        [
          id,
          provenance.resolvedModel,
          json({
            modelVersion: provenance.resolvedModel,
            analysisMetadata: provenance,
          }),
        ],
      );
    }
    await event(c, id, verificationFailed ? "partial" : "completed", {
      verificationSummary,
      findings: findings.length,
      ...(provenance ? { analysisMetadata: provenance } : {}),
    });
  });
}
async function fail(id, message) {
  return transaction(async (c) => {
    await c.query(
      "UPDATE assessments SET processing_status='failed',completed_at=now(),error_information=$2 WHERE id=$1 AND processing_status='processing'",
      [id, message],
    );
    await event(c, id, "failed", { error: message });
  });
}
function reviewEntry(d) {
  return {
    id: d.id,
    status: d.review_status,
    originalClassification: d.original_classification,
    finalClassification: d.expert_classification,
    reviewerIdentifier: d.reviewer_identifier,
    evidenceAudit: d.evidence_audit,
    notes: d.notes,
    explanation: d.explanation,
    followUp: d.follow_up,
    timestamp: d.reviewed_at.toISOString(),
  };
}
function criterionReviewEntry(row) {
  return {id:row.id,criterionId:row.criterion_id,originalStatus:row.original_status,status:row.analyst_status,
    reviewerIdentifier:row.reviewer_identifier,reason:row.reason,timestamp:row.reviewed_at.toISOString()};
}
function attachCriteria(finding, history, method) {
  if (finding.status==="Not Assessed" && finding.evidenceVerification?.status!=="failed")
    return finding;
  const archived = method === "gemini" && finding.evidenceVerification?.status !== "failed" &&
    (finding.archivedCriterionAssessments ?? (!finding.criterionAssessments && finding.evaluationMethod !== "ai-grounded-v3"));
  const criteria = finding.criterionAssessments || (finding.criteria || []).map(criterion =>
    describe(criterion,sourceEvidence(criterion.id,finding.excerpts)));
  const criterionAssessments = criteria.map(criterion => ({
    ...criterion,evidence:sourceEvidence(criterion.id,finding.excerpts),
    reviewHistory:history.filter(review => review.criterionId===criterion.id),
  }));
  const analystCriterionClassification = history.length ? classify(criterionAssessments.map(criterion => {
    const override = criterion.reviewHistory[0];
    return override ? {...criterion,status:override.status,conflict:false} : criterion;
  })) : null;
  return {...finding,criterionAssessments,archivedCriterionAssessments:archived,analystCriterionClassification};
}
async function get(id, c = database()) {
  if (!valid(id)) return null;
  const {
    rows: [a],
  } = await c.query(
    "SELECT a.*,d.original_filename,d.category,d.extracted_text,d.checksum,d.storage_reference,d.file_type FROM assessments a JOIN documents d ON d.id=a.document_id WHERE a.id=$1",
    [id],
  );
  if (!a) return null;
  const { rows: sections } = await c.query(
    "SELECT * FROM document_sections WHERE document_id=$1 ORDER BY sequence",
    [a.document_id],
  );
  const { rows: findings } = await c.query(
    "SELECT * FROM assessment_findings WHERE assessment_id=$1 ORDER BY identifier",
    [id],
  );
  const { rows: evidence } = await c.query(
    "SELECT e.*,s.page,s.heading FROM finding_evidence e JOIN assessment_findings f ON f.id=e.finding_id JOIN document_sections s ON s.id=e.source_section_id WHERE f.assessment_id=$1 ORDER BY e.start_offset,e.id",
    [id],
  );
  const { rows: reviews } = await c.query(
    "SELECT r.* FROM expert_reviews r JOIN assessment_findings f ON f.id=r.finding_id WHERE f.assessment_id=$1 ORDER BY r.sequence DESC",
    [id],
  );
  const { rows: criterionReviews } = await c.query(
    "SELECT r.* FROM criterion_reviews r JOIN assessment_findings f ON f.id=r.finding_id WHERE f.assessment_id=$1 ORDER BY r.sequence DESC",
    [id],
  );
  const {rows:analystReviews} = await c.query(
    "SELECT r.* FROM analyst_reviews r JOIN assessment_findings f ON f.id=r.finding_id WHERE f.assessment_id=$1 ORDER BY r.sequence DESC",
    [id],
  );
  const results = [];
  for (const f of findings) {
    const reviewHistory = reviews.filter(entry=>entry.finding_id===f.id).map(reviewEntry);
    const d = reviewHistory[0];
    const finding = {
      ...f.analysis_metadata,
      status: f.automated_classification,
      explanation: f.explanation,
      excerpts: evidence.filter(entry=>entry.finding_id===f.id).map((e) => ({
        ...e.retrieval_metadata,
        text: e.excerpt,
        start: e.start_offset,
        end: e.end_offset,
        sectionId: e.source_section_id,
        sourceId: a.document_id,
        documentId: a.document_id,
        page: e.page,
        section: e.heading,
        documentName: a.original_filename,
        documentVersion: a.checksum,
      })),
      reviewHistory,
      decision: d || {
            status: "Pending",
            finalClassification: null,
            notes: "",
            explanation: "",
            followUp: false,
            timestamp: null,
          },
    };
    const history = criterionReviews.filter(row=>row.finding_id===f.id).map(criterionReviewEntry);
    const analystReviewHistory = analystReviews.filter(row=>row.finding_id===f.id).map(row=>({
      ...row.payload,id:row.id,reviewerIdentifier:row.reviewer,timestamp:row.created_at.toISOString(),
    }));
    results.push({...attachCriteria(finding,history,a.analysis_method),analystReviewHistory,
      analystReview:analystReviewHistory.find(entry=>entry.status==="Completed") || null,
      analystDraft:analystReviewHistory[0]?.status==="Draft" ? analystReviewHistory[0] : null});
  }
  return {
    ...a.metadata,
    id: a.id,
    name: a.original_filename,
    category: a.metadata.category || a.category,
    createdAt: a.created_at.toISOString(),
    completedAt: a.completed_at?.toISOString(),
    processingStatus: a.processing_status,
    error: a.error_information,
    source: {
      id: a.document_id,
      name: a.original_filename,
      version: a.checksum,
      fileType: a.file_type,
      hasOriginal: !!a.storage_reference,
      text: a.extracted_text,
      sections: sections.map((s) => ({
        sectionId: s.id,
        documentId: a.document_id,
        sourceId: a.document_id,
        section: s.heading,
        page: s.page,
        text: s.text,
        start: s.start_offset,
        end: s.end_offset,
      })),
    },
    results,
  };
}
async function list() {
  const { rows } = await database().query(
    `SELECT a.id,a.metadata,a.processing_status,a.created_at,a.error_information,
      count(f.id) FILTER (WHERE COALESCE(f.analysis_metadata->'applicability'->>'status','In Scope')='In Scope')::int AS count,
      count(f.id) FILTER (WHERE (ar.id IS NOT NULL OR
        (r.review_status IN ('Confirmed','Overridden','Approved') AND r.expert_classification IS NOT NULL))
        AND COALESCE(f.analysis_metadata->'applicability'->>'status','In Scope')='In Scope')::int AS reviewed
      FROM assessments a
      LEFT JOIN assessment_findings f ON f.assessment_id=a.id
      LEFT JOIN LATERAL (SELECT review_status,expert_classification FROM expert_reviews WHERE finding_id=f.id ORDER BY sequence DESC LIMIT 1) r ON true
      LEFT JOIN LATERAL (SELECT id FROM analyst_reviews WHERE finding_id=f.id AND payload->>'status'='Completed' ORDER BY sequence DESC LIMIT 1) ar ON true
      GROUP BY a.id ORDER BY a.created_at DESC`,
  );
  return rows.map((a) => ({
    ...a.metadata,
    id: a.id,
    createdAt: a.created_at.toISOString(),
    processingStatus: a.processing_status,
    error: a.error_information,
    count: a.count,
    reviewed: a.reviewed,
    status:
      a.processing_status !== "completed"
        ? a.processing_status
        : a.count > 0 && a.count === a.reviewed
          ? "Reviewed"
          : "Review pending",
  }));
}
async function updateReview(id, findingId, input) {
  return transaction(async (c) => {
    if (!valid(id)) return null;
    await c.query("SELECT id FROM assessments WHERE id=$1 FOR UPDATE", [id]);
    const record = await get(id, c);
    const f = record?.results.find((f) => f.id === findingId);
    if (!f) return null;
    let updated;
    try {
      updated = review(f, input);
    } catch (e) {
      e.status = 400;
      throw e;
    }
    if (
      updated.decision.status === "Overridden" &&
      !updated.decision.explanation.trim()
    )
      throw Object.assign(Error("An override requires an explanation."), {
        status: 400,
      });
    if(identity()?.email) updated.decision.reviewerIdentifier=identity().email;
    const decision = await insertReview(c, id, f, updated.decision);
    if(identity()?.orgId) {
      await c.query("UPDATE control_assignments SET last_review_at=$1,coverage_status=$2 WHERE finding_key=$3",
        [decision.timestamp,decision.finalClassification||f.status,id+":"+findingId]);
      await require("./workspace-auth").audit(c,identity(),id+":"+findingId,"assessment_review",f.decision,decision);
    }
    await event(c, id, "expert_review", {
      findingId,
      original: f.status,
      previous: f.decision,
      decision,
    });
    return {...updated, decision, reviewHistory:[decision,...f.reviewHistory]};
  });
}
async function updateCriterionReview(id, findingId, criterionId, input) {
  const {status,reviewerIdentifier,reason} = input || {};
  const bad = message => Object.assign(Error(message),{status:400,publicMessage:message});
  if (!statuses.includes(status) || typeof reviewerIdentifier!=="string" ||
      !reviewerIdentifier.trim() || reviewerIdentifier.length>200 ||
      typeof reason!=="string" || !reason.trim() || reason.length>10000)
    throw bad("Select a criterion status and enter a reviewer identifier and reason.");
  if (!valid(id)) return null;
  return transaction(async c => {
    await c.query("SELECT id FROM assessments WHERE id=$1 FOR UPDATE",[id]);
    const record = await get(id,c);
    const finding = record?.results.find(row=>row.id===findingId);
    const criterion = finding?.criterionAssessments?.find(row=>row.id===criterionId);
    if (!criterion) return null;
    const {rows:[row]} = await c.query(
      "INSERT INTO criterion_reviews(id,finding_id,criterion_id,original_status,analyst_status,reviewer_identifier,reason) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",
      [randomUUID(),id+":"+findingId,criterionId,criterion.status,status,reviewerIdentifier.trim(),reason.trim()],
    );
    const review = criterionReviewEntry(row);
    await event(c,id,"criterion_review",{findingId,previousStatus:criterion.reviewHistory[0]?.status || criterion.status,review});
    if(identity()?.orgId) await require("./workspace-auth").audit(c,identity(),id+":"+findingId,"criterion_review",criterion.reviewHistory[0]||{status:criterion.status},review);
    const history = [review,...finding.criterionAssessments.flatMap(item=>item.reviewHistory)];
    return attachCriteria(finding,history,"gemini");
  });
}
async function saveAnalystReview(id, findingId, input) {
  const actor = identity();
  const fail = (message,status=400) => Object.assign(Error(message),{status,publicMessage:message});
  if (!actor?.userId || !["admin","grc"].includes(actor.role)) throw fail("Your role does not permit analyst reviews.",403);
  if (!valid(id)) return null;
  const statusesFinal = ["Present","Partial","Absent","Insufficient Evidence"];
  const validText = value => typeof value === "string" && value.length <= 10000;
  if (!input || !["Draft","Completed"].includes(input.status) || !Array.isArray(input.criteria) ||
      (input.evidence !== undefined && !Array.isArray(input.evidence)) ||
      !validText(input.notes) || !validText(input.justification) ||
      (input.finalClassification !== null && !statusesFinal.includes(input.finalClassification)))
    throw fail("Enter a valid analyst review.");
  return transaction(async c => {
    await c.query("SELECT id FROM assessments WHERE id=$1 FOR UPDATE",[id]);
    const record = await get(id,c);
    const finding = record?.results.find(row=>row.id===findingId);
    if (!finding) return null;
    if (finding.applicability && finding.applicability.status!=="In Scope") throw fail("This finding is outside the review scope.");
    const previous = finding.analystReviewHistory[0] || null;
    if ((previous?.id || null) !== input.revision) throw fail("This finding changed since you opened it. Reopen it to load the latest review.",409);
    const definitions = new Map((finding.criterionAssessments || []).map(row=>[row.id,row]));
    const verifyEvidence = references => {
      if (references.length>10) throw fail("Attach up to 10 manual references per criterion or finding.");
      return references.map(ref => {
        const section = record.source.sections.find(item=>item.sectionId===ref?.sectionId);
        if (!section || !Number.isInteger(ref.start) || !Number.isInteger(ref.end) ||
            ref.start<section.start || ref.end>section.end || ref.end<=ref.start || ref.end-ref.start>4000)
          throw fail("Select a valid passage within a source section.");
        const text = record.source.text.slice(ref.start,ref.end);
        if (!text.trim() || text!==section.text.slice(ref.start-section.start,ref.end-section.start))
          throw fail("The evidence does not match the saved source.");
        return {sectionId:section.sectionId,page:section.page,start:ref.start,end:ref.end,text};
      });
    };
    const seen = new Set();
    const criteria = input.criteria.map(row => {
      if (!row || !definitions.has(row.id) || seen.has(row.id) || (row.status!==null && !statuses.includes(row.status)) ||
          !validText(row.reason) || !Array.isArray(row.evidence) || row.evidence.length>10)
        throw fail("Invalid or duplicate criterion decision.");
      seen.add(row.id);
      return {id:row.id,status:row.status,reason:row.reason.trim(),evidence:verifyEvidence(row.evidence)};
    });
    const hasValidatedCriteria = [...definitions.values()].some(criterion=>verifiedCriterion(finding,criterion));
    const suggestedClassification = definitions.size && (hasValidatedCriteria || criteria.some(row=>row.status)) ? classify([...definitions.values()].map(criterion=>{
      const analyst = criteria.find(row=>row.id===criterion.id);
      return analyst?.status ? {status:analyst.status,conflict:false} : verifiedCriterion(finding,criterion) ? criterion : {status:"Unverified"};
    })) : null;
    const baseline = suggestedClassification || (statusesFinal.includes(finding.status) ? finding.status : null);
    const finalClassification = input.finalClassification || baseline;
    const overridden = finalClassification!==baseline;
    if (input.status==="Completed") {
      const issue=completionIssue(finding,criteria,finalClassification,baseline,input.justification);
      if(issue) throw fail(issue);
    }
    const payload = {status:input.status,criteria,evidence:verifyEvidence(input.evidence || []),suggestedClassification,finalClassification:input.status==="Completed"?finalClassification:input.finalClassification,
      justification:input.justification.trim(),notes:input.notes.trim(),overridden:input.status==="Completed" && overridden};
    const reviewId = randomUUID(), key=id+":"+findingId;
    await c.query("INSERT INTO analyst_reviews(id,finding_id,actor_id,reviewer,payload) VALUES($1,$2,$3,$4,$5)",
      [reviewId,key,actor.userId,actor.email,json(payload)]);
    if (input.status==="Completed")
      await c.query("UPDATE control_assignments SET last_review_at=now(),coverage_status=$1 WHERE finding_key=$2",[finalClassification,key]);
    await require("./workspace-auth").audit(c,actor,key,input.status==="Draft"?"analyst_draft":"analyst_review",
      previous ? {id:previous.id} : null,{id:reviewId,...payload});
    return (await get(id,c)).results.find(row=>row.id===findingId);
  });
}
module.exports = {
  saveDocument,
  getDocument,
  originalDocument,
  create,
  complete,
  fail,
  get,
  list,
  updateReview,
  updateCriterionReview,
  saveAnalystReview,
  valid,
};
