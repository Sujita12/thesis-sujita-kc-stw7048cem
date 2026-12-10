const {test} = require("node:test");
const assert = require("node:assert/strict");
const {runDevelopmentBenchmark} = require("../lib/development-benchmark");
const {auditEvidence, metrics} = require("../lib/validation");

test("100 scripted control cases reproducibly exercise all four classifications", () => {
  const result = runDevelopmentBenchmark();
  assert.equal(result.rows.length, 100);
  assert.equal(new Set(result.rows.map(row=>row.id)).size, 100);
  assert.deepEqual(result, runDevelopmentBenchmark());
  assert.deepEqual(result.metrics.matrix, [[25,0,0,0],[0,25,0,0],[0,0,25,0],[0,0,0,25]]);
  assert.equal(result.rows.filter(row=>row.scriptedPrediction!==row.ai).length, 25);
  assert.equal(result.metrics.citationCorrectness, 1);
  assert.equal(result.metrics.unsupportedClaimRate, 0);
});
test("invalid model evidence counts toward grounding rates even when classification is unscored", () => {
  const prediction = {
    supportedCriterionIds:["approval","review"],
    evidence:[{sectionId:"missing",quote:"Fabricated text",criterionIds:["approval"]},
      {sectionId:"known",quote:"Managers approve.",criterionIds:["review"]}],
  };
  const finding = {status:"Not Assessed",evidenceVerification:{status:"failed",failures:[{predictions:[prediction]}]}};
  const audit = auditEvidence(finding,{sections:[{sectionId:"known",text:"Managers approve."}]});
  assert.deepEqual(audit,{citations:2,located:1,claims:2,unsupported:1});
  const report = metrics([{expert:"Present",ai:"Not Assessed",aiVerification:"failed",
    review:{status:"Approved"},aiEvidenceAudit:audit,reviewedEvidence:{citations:2,correct:0,claims:4,unsupported:3}}],"ai");
  assert.equal(report.scored,0);
  assert.equal(report.citationCorrectness,0.5);
  assert.equal(report.unsupportedClaimRate,0.5);
  assert.equal(report.reviewedEvidence.citationCorrectness,0);
  assert.equal(report.reviewedEvidence.unsupportedClaimRate,0.75);
});
