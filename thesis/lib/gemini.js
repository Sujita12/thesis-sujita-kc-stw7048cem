require("./env");
function config() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL || "gemini-3.1-flash-lite";
  if (!/^[a-zA-Z0-9._-]{1,100}$/.test(model))
    throw Object.assign(Error("Invalid GEMINI_MODEL configuration."), {
      status: 503,
      publicMessage: "Check GEMINI_MODEL in the server configuration.",
    });
  const timeoutMs = Number(process.env.GEMINI_TIMEOUT_MS || 180000);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 600000)
    throw error(
      "GEMINI_TIMEOUT_MS must be between 1000 and 600000.",
      503,
      "AI_CONFIGURATION_ERROR",
    );
  const thinkingLevel =
    process.env.GEMINI_THINKING_LEVEL ||
    (/^gemini-[34][.-]/.test(model) ? "low" : undefined);
  if (
    thinkingLevel &&
    !["low", "medium", "high", "default"].includes(thinkingLevel)
  )
    throw error(
      "GEMINI_THINKING_LEVEL must be low, medium, high or default.",
      503,
      "AI_CONFIGURATION_ERROR",
    );
  return {
    timeoutMs,
    thinkingLevel: thinkingLevel === "default" ? undefined : thinkingLevel,
    provider: "gemini",
    apiKey,
    model,
    available: !!apiKey && !/^(YOUR_|REPLACE_|CHANGE_ME)/i.test(apiKey),
  };
}
function error(message, status = 502, code = "AI_PROVIDER_ERROR") {
  return Object.assign(Error(message), {
    status,
    code,
    publicMessage: message,
  });
}
async function readJson(response) {
  const reader = response.body?.getReader();
  if (!reader) throw error("Gemini returned an empty response.");
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 1048576) {
      await reader.cancel();
      throw error("Gemini response exceeded the allowed size.");
    }
    chunks.push(Buffer.from(value));
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw error("Gemini returned malformed JSON.");
  }
}
async function request(
  { instructions, input, schema, config: c },
  fetchImpl = fetch,
) {
  if (!c.available)
    throw error(
      "Gemini is not configured. Set GEMINI_API_KEY on the server.",
      503,
      "AI_NOT_CONFIGURED",
    );
  let response;
  try {
    response = await fetchImpl(
      "https://generativelanguage.googleapis.com/v1beta/models/" +
        encodeURIComponent(c.model) +
        ":generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": c.apiKey,
        },
        redirect: "error",
        signal: AbortSignal.timeout(c.timeoutMs || 180000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: instructions }] },
          contents: [
            { role: "user", parts: [{ text: JSON.stringify(input) }] },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            responseJsonSchema: schema,
            maxOutputTokens: 16000,
            candidateCount: 1,
            ...(c.thinkingLevel
              ? { thinkingConfig: { thinkingLevel: c.thinkingLevel } }
              : {}),
          },
        }),
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      if ([401, 403].includes(response.status))
        throw error(
          "Gemini rejected the API credentials. Check the server API key and project access.",
          503,
          "AI_AUTH_FAILED",
        );
      if (response.status === 429)
        throw error(
          "Gemini quota or rate limit reached. Check the provider quota before retrying.",
          429,
          "AI_RATE_LIMIT",
        );
      if (response.status === 404)
        throw error(
          "The configured Gemini model is unavailable. Check GEMINI_MODEL.",
          503,
          "AI_MODEL_UNAVAILABLE",
        );
      throw error(
        "Gemini could not complete the request. No findings were saved.",
      );
    }
    const data = await readJson(response);
    const candidate = data.candidates?.[0];
    if (
      data.promptFeedback?.blockReason ||
      !candidate ||
      candidate.finishReason !== "STOP"
    )
      throw error(
        "Gemini blocked or did not finish the analysis. No findings were saved.",
        502,
        "AI_INCOMPLETE",
      );
    const text = candidate.content?.parts
      ?.filter((p) => !p.thought && typeof p.text === "string")
      .map((p) => p.text)
      .join("");
    let value;
    try {
      value = JSON.parse(text);
    } catch {
      throw error(
        "Gemini did not return valid structured findings.",
        502,
        "AI_INVALID_RESPONSE",
      );
    }
    return {
      value,
      model: data.modelVersion || c.model,
      id: data.responseId || null,
      usage: data.usageMetadata || null,
    };
  } catch (e) {
    if (e.publicMessage) throw e;
    if (e.name === "TimeoutError" || e.name === "AbortError")
      throw error(
        "Gemini did not finish within " +
          Math.round((c.timeoutMs || 180000) / 1000) +
          " seconds. The failed assessment remains in history; no findings were saved.",
        504,
        "AI_TIMEOUT",
      );
    throw error(
      "Gemini could not be reached. Check the connection and retry.",
      502,
      "AI_NETWORK_ERROR",
    );
  }
}
module.exports = { config, request };
