const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readAssessment } = require("../public/assessment-stream");
function stream(lines, split = 7) {
  const bytes = new TextEncoder().encode(
    lines.map((e) => JSON.stringify(e)).join("\n") + "\n",
  );
  return new Response(
    new ReadableStream({
      start(c) {
        for (let i = 0; i < bytes.length; i += split)
          c.enqueue(bytes.slice(i, i + split));
        c.close();
      },
    }),
    { headers: { "Content-Type": "application/x-ndjson" } },
  );
}
test("progress decoder handles fragmented Unicode, heartbeats and completed records", async () => {
  const events = [];
  const record = {
    id: "test",
    processingStatus: "completed",
    name: "Politique � s�curit�",
  };
  const result = await readAssessment(
    stream([
      { type: "progress", stage: "auditing", message: "Auditing � s�curit�" },
      { type: "heartbeat" },
      { type: "result", record },
    ]),
    (e) => events.push(e),
  );
  assert.deepEqual(result, record);
  assert.equal(events.length, 1);
  assert.equal(events[0].message, "Auditing � s�curit�");
});
test("progress decoder reports failed or disconnected analysis rather than completion", async () => {
  await assert.rejects(
    () =>
      readAssessment(
        stream([
          { type: "progress", stage: "auditing" },
          { type: "error", error: "Gemini quota reached." },
        ]),
      ),
    /quota/,
  );
  await assert.rejects(
    () => readAssessment(stream([{ type: "progress", stage: "auditing" }])),
    /before completion/,
  );
  await assert.rejects(
    () =>
      readAssessment(
        new Response(JSON.stringify({ error: "Invalid framework." }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    /Invalid framework/,
  );
});

test('progress decoder accepts persisted partial results',async()=>{const record={id:'partial',processingStatus:'partial',verificationSummary:{successfullyAssessed:1,failed:1}};assert.deepEqual(await readAssessment(stream([{type:'result',record}])),record);});
