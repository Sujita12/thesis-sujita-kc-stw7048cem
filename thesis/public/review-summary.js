(function (root) {
const automatedLabels = ["Present","Partial","Absent","Insufficient Evidence","Not Assessed"];
const verificationFailed = finding => finding.evidenceVerification?.status === "failed";
const inReviewScope = finding => !finding.applicability || finding.applicability.status === "In Scope";
const completedReview = finding => finding.analystReview || (
  ["Approved","Confirmed","Overridden"].includes(finding.decision?.status) ? finding.decision : null
);
function analystStatus(finding) {
  const finished = completedReview(finding);
  if (finding.analystDraft) return "In progress";
  if (!finished) return "Pending";
  return finished.overridden || finished.status === "Overridden" ||
    (!finding.analystReview && finished.finalClassification !== finding.status) ? "Overridden" : "Completed";
}
const automatedCategory = finding => verificationFailed(finding) ? "Evidence Verification Failed" : finding.status;
function verifiedCriterion(finding,criterion) {
  return finding.evidenceVerification?.status==="verified" && !finding.archivedCriterionAssessments &&
    !criterion.conflict && criterion.status!=="Unverified" && !!criterion.evidence?.length;
}
function completionIssue(finding,criteria,finalClassification,suggestion,justification) {
  const definitions=finding.criterionAssessments || [];
  for (const definition of definitions) {
    const decision=criteria.find(row=>row.id===definition.id);
    if (!decision?.status && definition.optional!==true)
      return "Confirm or assess each required criterion before completing the review.";
    if (!decision?.status) continue;
    const automated=verifiedCriterion(finding,definition);
    if ((definition.conflict || decision.status!==definition.status) && !decision.reason.trim() && automated)
      return "Explain each change to a verified automated decision.";
    if (definition.conflict && !decision.reason.trim())
      return "Explain each decision that resolves conflicting evidence.";
    if (decision.status!=="Unverified" && !automated && !decision.evidence.length)
      return "Attach source evidence for each material criterion judgment.";
  }
  if (!finalClassification) return "Select a final analyst classification.";
  if (finalClassification!==suggestion && !justification.trim())
    return "Explain why the final classification differs from the suggested classification.";
  return "";
}
function assessmentSummary(record) {
  const scoped = record.results.filter(inReviewScope);
  const count = (values, key, findings=scoped) => values.map(value=>[value,findings.filter(finding=>key(finding)===value).length]);
  const reviewed = scoped.filter(finding=>completedReview(finding)?.finalClassification);
  return {
    applicable:scoped.length,
    excluded:record.results.length-scoped.length,
    reviewed:reviewed.length,
    automated:count([...automatedLabels,"Evidence Verification Failed"],automatedCategory),
    progress:count(["Pending","In progress","Completed","Overridden"],analystStatus),
    final:count(automatedLabels,finding=>completedReview(finding).finalClassification,reviewed)
      .filter(([value,total])=>value!=="Not Assessed" || total>0),
  };
}

const model={automatedLabels,verificationFailed,verifiedCriterion,completionIssue,inReviewScope,completedReview,analystStatus,automatedCategory,assessmentSummary};
if (typeof module==="object" && module.exports) module.exports=model;
else root.PolicyReviewSummary=model;
})(globalThis);
