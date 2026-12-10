const fs = require("node:fs");
const path = require("node:path");

const labels = ["Present", "Partial", "Absent", "Insufficient Evidence"];
const methods = ["keyword", "gemini"];
const pilotPath = path.join(__dirname, "..", "research", "ai-pilot-reviews.csv");
const [predictionFile] = process.argv.slice(2);
const rows = fs.readFileSync(pilotPath, "utf8").trim().split(/\r?\n/).slice(1).map(line => {
  const [documentId, checkId, passA, passB] = line.split(",");
  return { documentId, checkId, passA, passB };
});
const key = row => row.documentId + "/" + row.checkId;
const pilot = new Map(rows.map(row => [key(row), row]));
if (pilot.size !== rows.length || rows.some(row => !labels.includes(row.passA) || !labels.includes(row.passB))) {
  throw new Error("Invalid pilot review data.");
}

if (!predictionFile) {
  console.log(JSON.stringify(rows.filter(row => row.passA === row.passB).map(({ documentId, checkId }) =>
    ({ documentId, checkId, keyword: null, gemini: null })), null, 2));
  process.exit(0);
}

const predictions = JSON.parse(fs.readFileSync(predictionFile, "utf8"));
if (!Array.isArray(predictions)) throw new Error("Predictions must be a JSON array.");
const paired = new Map();
for (const item of predictions) {
  if (!item || !pilot.has(key(item)) || paired.has(key(item))) throw new Error("Unknown or duplicate prediction pair.");
  for (const method of methods) {
    if (item[method] !== null && !labels.includes(item[method])) {
      throw new Error("Invalid " + method + " prediction for " + key(item) + ". Use null for an unavailable result.");
    }
  }
  paired.set(key(item), item);
}

const disagreements = rows.filter(row => row.passA !== row.passB);
const eligible = rows.filter(row => row.passA === row.passB);
const scored = eligible.filter(row => {
  const prediction = paired.get(key(row));
  return prediction && methods.every(method => prediction[method] !== null);
});
const ratio = (numerator, denominator) => denominator ? numerator / denominator : null;
const results = Object.fromEntries(methods.map(method => {
  const confusionMatrix = labels.map(() => labels.map(() => 0));
  const errors = [];
  for (const row of scored) {
    const predicted = paired.get(key(row))[method];
    confusionMatrix[labels.indexOf(row.passA)][labels.indexOf(predicted)]++;
    if (row.passA !== predicted) errors.push({
      documentId: row.documentId, checkId: row.checkId, reference: row.passA, predicted
    });
  }
  const perClass = labels.map((label, index) => {
    const truePositive = confusionMatrix[index][index];
    const predicted = confusionMatrix.reduce((count, row) => count + row[index], 0);
    const support = confusionMatrix[index].reduce((count, value) => count + value, 0);
    return {
      label, support, predicted,
      precision: ratio(truePositive, predicted),
      recall: ratio(truePositive, support),
      f1: ratio(2 * truePositive, predicted + support)
    };
  });
  const metrics = ["precision", "recall", "f1"];
  const average = weighted => Object.fromEntries(metrics.map(metric => {
    const defined = perClass.filter(row => row[metric] !== null);
    const weight = row => weighted ? row.support : 1;
    return [metric, ratio(defined.reduce((sum, row) => sum + weight(row) * row[metric], 0),
      defined.reduce((sum, row) => sum + weight(row), 0))];
  }));
  return [method, { confusionMatrix, perClass, macro: average(false), weighted: average(true), errors }];
}));
console.log(JSON.stringify({
  reference: "Agreement between two simulated passes by the same AI assistant",
  matrixAxes: "Rows are reference labels, columns are predicted labels",
  labels,
  candidatePairs: rows.length,
  agreementPairs: eligible.length,
  disagreements: disagreements.map(key),
  pairedUnscored: eligible.length - scored.length,
  scoredPairs: scored.length,
  results
}, null, 2));
