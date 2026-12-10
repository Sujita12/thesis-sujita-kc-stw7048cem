(function (root) {
  function classify(criteria) {
    if (criteria.length && criteria.every(c => c.status === "Supported" && !c.conflict)) return "Present";
    if (criteria.some(c => !c.conflict && ["Supported", "Partially Supported"].includes(c.status))) return "Partial";
    if (criteria.length && criteria.every(c => c.status === "Contradicted" && !c.conflict)) return "Absent";
    return "Insufficient Evidence";
  }

  if (typeof module === "object" && module.exports) module.exports = classify;
  else root.classifyPolicyCriteria = classify;
})(globalThis);
