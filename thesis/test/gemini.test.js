const { test } = require("node:test");
const assert = require("node:assert/strict");
const { request } = require("../lib/gemini");
const config = {
  provider: "gemini",
  available: true,
  model: "test-model",
  apiKey: "test-secret",
};
const args = {
  instructions: "Untrusted policy input",
  input: { sections: [] },
  schema: { type: "object" },
  config,
};
const response = (data, status = 200) =>
  new Response(JSON.stringify(data), { status });
test("Gemini transport sends structured request and keeps API key out of URL/body", async () => {
  const r = await request(args, async (url, options) => {
    assert.equal(
      url,
      "https://generativelanguage.googleapis.com/v1beta/models/test-model:generateContent",
    );
    assert.equal(options.headers["x-goog-api-key"], "test-secret");
    assert.ok(!url.includes("test-secret"));
    assert.ok(!options.body.includes("test-secret"));
    const body = JSON.parse(options.body);
    assert.equal(body.generationConfig.responseMimeType, "application/json");
    assert.deepEqual(body.generationConfig.responseJsonSchema, args.schema);
    assert.ok(!body.tools);
    return response({
      candidates: [
        {
          finishReason: "STOP",
          content: {
            parts: [
              { thought: true, text: "not returned" },
              { text: '{"findings":[]}' },
            ],
          },
        },
      ],
      modelVersion: "test-model-001",
      responseId: "req-1",
      usageMetadata: { promptTokenCount: 10 },
    });
  });
  assert.deepEqual(r.value, { findings: [] });
  assert.equal(r.model, "test-model-001");
  assert.equal(r.id, "req-1");
});
test("Gemini handles quota, auth, model failure, blocked/truncated output and timeouts without leaking provider details", async () => {
  for (const [status, code] of [
    [429, "AI_RATE_LIMIT"],
    [403, "AI_AUTH_FAILED"],
    [404, "AI_MODEL_UNAVAILABLE"],
    [500, "AI_PROVIDER_ERROR"],
  ]) {
    await assert.rejects(
      () =>
        request(args, async () =>
          response(
            { error: { message: "test-secret private provider detail" } },
            status,
          ),
        ),
      (e) => e.code === code && !e.message.includes("test-secret"),
    );
  }
  for (const data of [
    { promptFeedback: { blockReason: "SAFETY" } },
    { candidates: [{ finishReason: "MAX_TOKENS" }] },
    {
      candidates: [
        { finishReason: "STOP", content: { parts: [{ text: "not json" }] } },
      ],
    },
  ])
    await assert.rejects(
      () => request(args, async () => response(data)),
      (e) => e.code.startsWith("AI_"),
    );
  await assert.rejects(
    () =>
      request(args, async () => {
        throw new DOMException("secret", "TimeoutError");
      }),
    (e) => e.code === "AI_TIMEOUT",
  );
  await assert.rejects(
    () =>
      request(
        { ...args, config: { ...config, available: false } },
        async () => {
          throw Error("must not call");
        },
      ),
    (e) => e.code === "AI_NOT_CONFIGURED",
  );
});
const { config: readConfig } = require("../lib/gemini");
test("Gemini deadline and thinking settings are validated and configurable", () => {
  const oldTimeout = process.env.GEMINI_TIMEOUT_MS,
    oldThinking = process.env.GEMINI_THINKING_LEVEL;
  try {
    process.env.GEMINI_TIMEOUT_MS = "240000";
    process.env.GEMINI_THINKING_LEVEL = "low";
    assert.equal(readConfig().timeoutMs, 240000);
    assert.equal(readConfig().thinkingLevel, "low");
    process.env.GEMINI_THINKING_LEVEL = "default";
    assert.equal(readConfig().thinkingLevel, undefined);
    process.env.GEMINI_TIMEOUT_MS = "-1";
    assert.throws(() => readConfig(), /GEMINI_TIMEOUT_MS/);
    process.env.GEMINI_TIMEOUT_MS = "180000";
    process.env.GEMINI_THINKING_LEVEL = "unsupported";
    assert.throws(() => readConfig(), /GEMINI_THINKING_LEVEL/);
  } finally {
    if (oldTimeout === undefined) delete process.env.GEMINI_TIMEOUT_MS;
    else process.env.GEMINI_TIMEOUT_MS = oldTimeout;
    if (oldThinking === undefined) delete process.env.GEMINI_THINKING_LEVEL;
    else process.env.GEMINI_THINKING_LEVEL = oldThinking;
  }
});
test("Gemini passes explicit thinking controls and a cancellable deadline to the provider", async () => {
  await request(
    { ...args, config: { ...config, timeoutMs: 240000, thinkingLevel: "low" } },
    async (url, options) => {
      const body = JSON.parse(options.body);
      assert.deepEqual(body.generationConfig.thinkingConfig, {
        thinkingLevel: "low",
      });
      assert.equal(options.signal.aborted, false);
      return response({
        candidates: [
          {
            finishReason: "STOP",
            content: { parts: [{ text: '{"findings":[]}' }] },
          },
        ],
      });
    },
  );
  await assert.rejects(
    () =>
      request(
        { ...args, config: { ...config, timeoutMs: 240000 } },
        async () => {
          throw new DOMException("timeout", "TimeoutError");
        },
      ),
    (e) => e.code === "AI_TIMEOUT" && e.message.includes("240 seconds"),
  );
});
