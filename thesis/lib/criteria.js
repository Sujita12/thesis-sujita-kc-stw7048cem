const statuses = ["Supported", "Partially Supported", "Unverified", "Contradicted"];
const relationships = ["Supports", "Partially Supports", "Contradicts"];
const gaps = {
  Obligation: "An explicit obligation",
  Implementation: "Documentation of actual practice",
  Record: "A record showing the activity occurred",
  Timing: "The required timing or frequency",
  Ownership: "The responsible role or owner",
  Scope: "The covered people, systems, or situations",
  Other: "Evidence addressing the remaining requirement",
};

function evidenceStatus(evidence) {
  const full = evidence.some(e => e.relationship === "Supports");
  const partial = evidence.some(e => e.relationship === "Partially Supports");
  const negative = evidence.some(e => e.relationship === "Contradicts");
  return {status: negative ? "Contradicted" : full ? "Supported" : partial ? "Partially Supported" : "Unverified",
    conflict: negative && (full || partial)};
}

const classify = require("../public/criterion-classification");

function describe(criterion, evidence, gapType) {
  const {status, conflict} = evidenceStatus(evidence);
  const target = criterion.description.trim().replace(/[.?!]+$/, "");
  const hasGap = status === "Unverified" || status === "Partially Supported";
  const detail = gapType && gapType!=="Other" ? gaps[gapType] : null;
  const gap = hasGap ? (detail ? detail+" for this criterion." : target) : null;
  const reasoning = conflict ? "Source passages point in different directions. Analyst review is required."
    : {
      Supported: "The cited evidence was assessed as supporting this criterion in full.",
      "Partially Supported": "The cited evidence was assessed as supporting only part of this criterion.",
      Unverified: "The assessment found no source passage establishing this criterion.",
      Contradicted: "The cited evidence was assessed as explicitly refuting this criterion.",
    }[status];
  const question = !hasGap ? null : detail
    ? 'What source, if any, establishes '+detail.toLowerCase()+' for "'+target+'"?'
    : status === "Partially Supported"
      ? 'What additional documentation addresses the remaining elements of "' + target + '"?'
      : 'What documentation, if any, addresses "' + target + '"?';
  return {...criterion,status,conflict,reasoning,gap,question};
}

function summarize(criteria, classification) {
  const counts = statuses.map(status => ({
    status, count: criteria.filter(c => c.status === status).length,
  })).filter(group => group.count);
  const summary = "Criterion findings yield " + classification + ". " +
    counts.map(({status,count})=>count+" "+status.toLowerCase()).join(", ") + ".";
  return summary + (criteria.some(c => c.conflict) ? " Conflicting source evidence requires analyst review." : "");
}

function sourceEvidence(criterionId, excerpts) {
  return excerpts.flatMap(excerpt => (excerpt.aiQuotes || []).flatMap(quote => {
    const relationship = quote.criterionIds?.includes(criterionId) ? "Supports"
      : quote.partialCriterionIds?.includes(criterionId) ? "Partially Supports"
      : quote.refutedCriterionIds?.includes(criterionId) ? "Contradicts" : null;
    return relationship ? [{
      relationship,text:quote.text,start:quote.start,end:quote.end,sectionId:excerpt.sectionId,
      page:excerpt.page,documentId:excerpt.documentId,documentName:excerpt.documentName,documentVersion:excerpt.documentVersion,
    }] : [];
  }));
}

module.exports = {statuses,relationships,gaps,evidenceStatus,classify,describe,summarize,sourceEvidence};
