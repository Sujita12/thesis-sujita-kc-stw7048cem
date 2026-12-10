const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { analyzeAI } = require("../lib/ai-assessment");
const { structure } = require("../lib/extraction");
const gemini = require("../lib/gemini");
const { metrics, labels } = require("../lib/validation");

const research = path.join(__dirname, "../research");
const packet = path.join(research, "reviewer-packet-v2");
function readCsv(file) {
  return fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "").trim().split(/\r?\n/).map(line => {
    if (!/^"(?:[^"]|"")*"(?:,"(?:[^"]|"")*")*$/.test(line)) throw Error("Expected fully quoted single-line CSV rows.");
    return [...line.matchAll(/"((?:[^"]|"")*)"/g)].map(match => match[1].replaceAll('""', '"'));
  }).map((values, index, all) => index === 0 ? null :
    Object.fromEntries(all[0].map((header, column) => [header, values[column]]))).slice(1);
}
const checks = readCsv(path.join(packet, "policy-checks-v2-draft.csv"));
const ignored = new Set("does the policy require specify identify define address state set before after when from with only that whether must who how and for are its using during upon ends which".split(" "));
function tokens(text) {
  return [...new Set((text.toLowerCase().match(/[a-z]{3,}/g) || [])
    .filter(word => !ignored.has(word))
    .map(word => word.replace(/(?:ing|ed|s)$/, "")))];
}
function keyword(source, question) {
  const terms = tokens(question);
  const best = Math.max(0, ...source.sections.map(section => {
    const words = new Set(tokens(section.text));
    return terms.filter(term => words.has(term)).length;
  }));
  return best >= 3 ? "Present" : best ? "Partial" : "Insufficient Evidence";
}
async function main() {
  const manifest = JSON.parse(fs.readFileSync(path.join(packet, "manifest.json"), "utf8"));
  const rubric = fs.readFileSync(path.join(packet, "reviewer-rubric-revisions.md"), "utf8");
  const specificRules = new Map([...rubric.matchAll(/^\| (\w+\d+) \| (.*?) \|$/gm)]
    .map(match => [match[1], match[2]]));
  specificRules.set("AU03", "Require approval before installation. A mandatory request without required approval is Partial.");
  specificRules.set("BC03", "Require both testing and recording results. One established element is Partial. No exercise scheduled this year does not establish absence of a standing requirement.");
  const config = gemini.config();
  const outputPath = path.join(research, "v2-engine-results.json");
  const previous = process.argv.includes("--retry-missing") ? JSON.parse(fs.readFileSync(outputPath, "utf8")) : null;
  if (previous && previous.requestedModel !== config.model) throw Error("Retry requires the original model.");
  async function assessDocument(doc) {
    const bytes = fs.readFileSync(path.join(packet, doc.id + ".txt"));
    if (createHash("sha256").update(bytes).digest("hex") !== doc.sha256) throw Error("Policy hash mismatch: " + doc.id);
    const source = structure([{ page: null, text: bytes.toString("utf8") }], doc.id);
    const requirements = checks.filter(check => check.PolicyCategory === doc.category).map(check => ({
      id: check.CheckId,
      title: check.PolicyEvidenceQuestion,
      description: check.PolicyEvidenceQuestion,
      framework: "SOC 2",
      applicableCategories: [doc.category],
      criteria: [{ id: "coverage", description: [check.PolicyEvidenceQuestion, specificRules.get(check.CheckId)].filter(Boolean).join(" ") }],
    }));
    const priorRows = previous?.predictions.filter(row => row.documentId === doc.id) || [];
    const pending = requirements.filter(check => !priorRows.some(row => row.checkId === check.id && row.gemini !== null));
    if (pending.length === 0) return priorRows;
    let ai = [];
    let error = null;
    if (config.available) {
      try {
        const groups = process.argv.includes("--one-check") ? pending.map(check => [check]) : [pending];
        for (const group of groups) {
          try {
            ai.push(...await analyzeAI(source, ["SOC 2"], doc.category, gemini.request, config, undefined, group));
          } catch (failure) {
            error = failure.code || failure.publicMessage || "Gemini request failed";
          }
        }
      } catch (failure) {
        error = failure.code || failure.publicMessage || "Gemini request failed";
      }
    } else {
      error = "Gemini is not configured";
    }
    const predictions = [];
    for (const check of requirements) {
      const prior = priorRows.find(row => row.checkId === check.id && row.gemini !== null);
      if (prior) { predictions.push(prior); continue; }
      const result = ai.find(finding => finding.id === check.id);
      predictions.push({ documentId: doc.id, checkId: check.id, keyword: keyword(source, check.title),
        gemini: labels.includes(result?.status) ? result.status : null,
        model: result?.analysisMetadata?.modelVersion || config.model,
        evidence: result?.excerpts || [],
        error: (result ? null : error) || (result?.evidenceVerification?.status === "failed" ? "Evidence verification failed" : null) });
    }
    console.log(doc.id, ai.filter(result => labels.includes(result.status)).length + "/" + requirements.length, error || "");
    return predictions;
  }
  const predictions = [];
  for (let offset = 0; offset < manifest.documents.length; offset += 4) {
    predictions.push(...(await Promise.all(manifest.documents.slice(offset, offset + 4).map(assessDocument))).flat());
  }
  const key = row => row.documentId + "/" + row.checkId;
  const refs = readCsv(path.join(research, "v2-provisional-reference.csv"));
  const index = new Map(refs.map(row => [row.DocumentId + "/" + row.CheckId, row]));
  if (index.size !== 64 || predictions.length !== 64 || new Set(predictions.map(key)).size !== 64 ||
      predictions.some(row => !index.has(key(row)))) throw Error("Reference and prediction keys differ.");
  const agreed = predictions.filter(row => {
    const reference = index.get(key(row));
    return reference.FirstLabel === reference.SecondLabel && labels.includes(reference.FirstLabel);
  }).map(row => ({ ...row, expert: index.get(key(row)).FirstLabel, review: {status:"Approved"} }));
  const paired = agreed.filter(row => row.gemini !== null);
  const provisional = predictions.flatMap(row => {
    const reference = index.get(key(row));
    return labels.includes(reference.ProvisionalLabel)
      ? [{ ...row, expert: reference.ProvisionalLabel, review: { status: "Approved" } }]
      : [];
  });
  const pairedProvisional = provisional.filter(row => row.gemini !== null);
  const report = { reference: "AI-assisted, human-reviewed agreement only",
    candidateCases: agreed.length, excludedDisputes: predictions.length - agreed.length,
    unavailableGemini: agreed.length - paired.length, requestedModel: config.model,
    keywordAllAgreed: metrics(agreed, "keyword"),
    pairedKeyword: metrics(paired, "keyword"), pairedGemini: metrics(paired, "gemini"),
    reviewedAdjudication: {
      reference: "AI-assisted, human-reviewed agreement plus human-reviewed AI adjudications",
      candidateCases: provisional.length,
      excludedUnresolved: predictions.length - provisional.length,
      unavailableGemini: provisional.length - pairedProvisional.length,
      keywordAllReviewed: metrics(provisional, "keyword"),
      pairedKeyword: metrics(pairedProvisional, "keyword"),
      pairedGemini: metrics(pairedProvisional, "gemini"),
    },
    predictions };
  fs.writeFileSync(outputPath, JSON.stringify(report, null, 2) + "\n");
  console.log("Paired:", paired.length, "of", agreed.length);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });



