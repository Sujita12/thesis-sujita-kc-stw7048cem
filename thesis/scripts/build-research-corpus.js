const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const directory = path.join(__dirname, "..", "research");
const source = fs.readFileSync(path.join(directory, "corpus-source.txt"), "utf8");
const destination = process.argv[2];
if (!destination) throw new Error("Supply a new output directory.");
const rows = source.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
const corpus = rows.map((row, index) => {
  const [category, ...fields] = row.split("|");
  if (fields.length !== 6 || [category, ...fields].some(value => !value.trim())) {
    throw new Error("Invalid document on line " + (index + 1));
  }
  const id = "PL-" + String(index + 1).padStart(2, "0");
  let text = category + "\n\n";
  const sections = [];
  for (let field = 0; field < fields.length; field += 2) {
    const [heading, body] = fields.slice(field, field + 2);
    text += heading + "\n";
    sections.push({ id: id + "-S" + (field / 2 + 1), heading, start: text.length, end: text.length + body.length });
    text += body + "\n\n";
  }
  return { id, category, text, sections, sha256: crypto.createHash("sha256").update(text).digest("hex") };
});
if (new Set(corpus.map(document => document.sha256)).size !== corpus.length) throw new Error("Duplicate source text.");
fs.mkdirSync(destination);
for (const { id, text } of corpus) fs.writeFileSync(path.join(destination, id + ".txt"), text);
const manifest = corpus.map(({ text, ...document }) => document);
const sheet = manifest.flatMap(document => document.sections.map(section => ({
  documentId: document.id, sectionId: section.id, annotations: []
})));
const write = (name, value) => fs.writeFileSync(path.join(destination, name), JSON.stringify(value, null, 2) + "\n");
write("manifest.json", { version: "synthetic-corpus-1.0", documents: manifest });
write("reviewer-sheet.json", sheet);
console.log(corpus.length + " documents, " + sheet.length + " sections, 0 annotations");
