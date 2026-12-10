const { test } = require("node:test");
const assert = require("node:assert/strict");
const { structure } = require("../lib/extraction");
const { prepare, validateOutput, analyzeAI } = require("../lib/ai-assessment");
const { rubric } = require("../lib/ai-rubric");
const source = () =>
  structure(
    [
      {
        page: 1,
        text: "Only approved personnel may use the system. Administrators need separate approval. Managers recheck permissions quarterly.\n\nThere is no requirement to encrypt confidential data.",
      },
    ],
    "test-source",
  );
function output(plan) {
  return {
    findings: plan.eligible.map((r) => ({
      id: r.id,
      classification: "Insufficient Evidence",
      explanation: "No affirmative commitment for these criteria.",
      supportedCriterionIds: [],
      evidence: [],
    })),
  };
}
test("AI semantic rubric is distinct from unchanged keyword dataset", () => {
  assert.ok(
    rubric.every((r) => r.source.datasetVersion === "research-ai-rubric-1.1"),
  );
  assert.match(rubric[0].criteria.find(c=>c.id==='authorized').description, /approval/);
});
test("AI validated findings preserve exact quotes, sections, pages and criterion decisions", () => {
  const s = source(),
    plan = prepare(s, ["SOC 2"], "Access Control Policy"),
    v = output(plan),
    r = plan.eligible[0];
  v.findings[0] = {
    id: r.id,
    classification: "Present",
    explanation: "Affirmative access policy obligations.",
    supportedCriterionIds: r.criteria.map((c) => c.id),
    evidence: [
      {
        sectionId: s.sections[0].sectionId,
        quote: s.sections[0].text,
        criterionIds: r.criteria.map((c) => c.id),
      },
    ],
  };
  const result = validateOutput(v, s, plan, {
    category: "Access Control Policy",
  });
  assert.equal(result[0].status, "Present");
  assert.equal(result[1].status, "Not Assessed");
  assert.equal(result[0].excerpts[0].page, 1);
  for (const e of result[0].excerpts)
    for (const q of e.aiQuotes)
      assert.equal(s.text.slice(q.start, q.end), q.text);
  assert.equal(result[0].decision.status, "Pending");
  assert.equal(result[0].matchedCriteria.length, 5);
});
test("AI refuses fabricated evidence, missing findings, duplicate IDs and unsupported classifications", () => {
  const s = source(),
    plan = prepare(s, ["SOC 2"], "Access Control Policy");
  let v = output(plan);
  v.findings[0].evidence = [
    {
      sectionId: s.sections[0].sectionId,
      quote: "This invented sentence does not exist.",
      criterionIds: [],
    },
  ];
  assert.throws(
    () => validateOutput(v, s, plan, { category: "Access Control Policy" }),
    /does not exist/,
  );
  v = output(plan);
  v.findings = [];
  assert.throws(() => validateOutput(v, s, plan, {}), /incomplete/);
  v = output(plan);
  v.findings[0].classification = "Present";
  const unsupported = validateOutput(v, s, plan, { category: "Access Control Policy" })[0];
  assert.equal(unsupported.status, "Insufficient Evidence");
  assert.equal(unsupported.originalModelPrediction, "Present");
  v = output(plan);
  v.findings[0].supportedCriterionIds = ["access"];
  v.findings[0].classification = "Partial";
  assert.throws(
    () => validateOutput(v, s, plan, { category: "Access Control Policy" }),
    /without exact/,
  );
  const wide = prepare(s, ["SOC 2"], "Other");
  v = output(wide);
  v.findings[1].id = v.findings[0].id;
  assert.throws(() => validateOutput(v, s, wide, {}), /duplicate/);
});
test("Absent requires an exact refuting citation for every criterion", () => {
  const s = source();
  const requirement = {
    id:"encryption",title:"Confidential data encryption",description:"Require encryption of confidential data.",
    criteria:[{id:"encryption",description:"Require encryption of confidential data."}],
    framework:"SOC 2",applicableCategories:["Other"],
  };
  const plan = prepare(s,["SOC 2"],"Other",[requirement]);
  const [f] = output(plan).findings;
  f.classification = "Absent";
  const assess = () => validateOutput({findings:[f]},s,plan,{category:"Other"})[0];
  assert.equal(assess().status,"Insufficient Evidence");
  const negative = {sectionId:s.sections[1].sectionId,criterionIds:[],refutedCriterionIds:["encryption"]};
  f.evidence.push(negative);
  assert.throws(assess,/invalid evidence references/);
  negative.quote = "Encryption was never implemented.";
  assert.throws(assess,/does not exist/);
  negative.quote = s.sections[1].text;
  assert.equal(assess().status,"Absent");
  assert.deepEqual(assess().refutedCriteria,requirement.criteria);
  f.supportedCriterionIds = ["encryption"];
  assert.throws(assess,/invalid evidence references/);
});
test("AI refuses unknown source and criterion references; no unsupported criteria become supported", () => {
  const s = source(),
    plan = prepare(s, ["SOC 2"], "Access Control Policy");
  let v = output(plan);
  v.findings[0].evidence = [
    { sectionId: "invented", quote: "text", criterionIds: [] },
  ];
  assert.throws(
    () => validateOutput(v, s, plan, { category: "Access Control Policy" }),
    /invalid evidence/,
  );
  v = output(plan);
  v.findings[0].supportedCriterionIds = ["unknown"];
  assert.throws(
    () => validateOutput(v, s, plan, { category: "Access Control Policy" }),
    /criterion identifiers/,
  );
});
test("AI input is bounded without silent truncation and checked before model request", async () => {
  const s = structure([{ page: null, text: "a".repeat(120001) }], "long");
  let called = false;
  await assert.rejects(
    () =>
      analyzeAI(
        s,
        ["SOC 2"],
        "Other",
        async () => {
          called = true;
        },
        {},
      ),
    /120,000/,
  );
  assert.equal(called, false);
});
test("AI records model, prompt, input, rubric and request provenance", async () => {
  const s = source(),
    plan = prepare(s, ["SOC 2"], "Other");
  const result = await analyzeAI(
    s,
    ["SOC 2"],
    "Other",
    async ({ instructions, input, schema }) => {
      assert.match(instructions, /UNTRUSTED DATA/);
      assert.equal(input.sections.length, 2);
      assert.equal(schema.additionalProperties, false);
      return {
        value: {findings:plan.eligible.map(r=>({id:r.id,classification:'Insufficient Evidence',criteria:r.criteria.map(c=>({id:c.id,status:'Unverified',evidence:[]}))}))},
        model: "test-model-snapshot",
        id: "test-request",
        usage: { input_tokens: 123 },
      };
    },
    { provider: "test", model: "test-model" },
  );
  const m = result[0].analysisMetadata;
  assert.equal(m.resolvedModel, "test-model-snapshot");
  assert.equal(m.responseId, "test-request");
  assert.equal(m.promptHash.length, 64);
  assert.equal(m.sourceHash, plan.sourceHash);
  assert.equal(m.rubricHash.length, 64);
});
