const { test } = require("node:test");
const assert = require("node:assert/strict");
const { analyze, review } = require("../lib/assessment");
const text =
  "Access is authorized and privilege review is required. Incident response reporting requires escalation.";
test("real source offsets and scope classifications", () => {
  const rows = analyze(text, ["ISO 27001"], "Access Control Policy", "source");
  assert.equal(rows.length, 8);
  assert.equal(rows[0].status, "Present");
  assert.equal(rows[1].status, "Not Assessed");
  for (const r of rows)
    for (const e of r.excerpts)
      assert.equal(text.slice(e.start, e.end), e.text);
});
test("missing evidence is insufficient", () => {
  assert.ok(
    analyze(
      "Unrelated document content with no relevant terminology.",
      ["SOC 2"],
      "Other",
      "source",
    ).every((r) => r.status === "Insufficient Evidence" && r.excerpts.length === 0),
  );
});
test("confirm and override preserve original prediction", () => {
  const f = analyze(text, ["SOC 2"], "Other", "source")[0];
  assert.equal(
    review(f, { action: "confirm", finalClassification: f.status }).decision
      .status,
    "Confirmed",
  );
  const changed = review(f, {
    action: "override",
    finalClassification: "Absent",
    explanation: "Negated obligation",
    notes: "Expert notes",
    followUp: true,
  });
  assert.equal(changed.status, f.status);
  assert.equal(changed.decision.finalClassification, "Absent");
  assert.throws(() =>
    review(f, {
      action: "override",
      finalClassification: "Absent",
      explanation: "",
    }),
  );
  assert.equal(
    review(changed, { action: "notes", notes: "Updated" }).decision
      .finalClassification,
    "Absent",
  );
});
