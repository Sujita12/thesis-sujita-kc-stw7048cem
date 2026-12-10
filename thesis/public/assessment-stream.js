(function (root) {
  async function readAssessment(response, onProgress = () => {}) {
    if (
      !response.headers.get("content-type")?.includes("application/x-ndjson")
    ) {
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "Assessment request failed.");
      return data;
    }
    const reader = response.body.getReader(),
      decoder = new TextDecoder();
    let pending = "",
      result;
    function consume(line) {
      if (!line.trim()) return;
      let event;
      try {
        event = JSON.parse(line);
      } catch {
        throw Error(
          "Invalid progress response. Check assessment history before retrying.",
        );
      }
      if (event.type === "error")
        throw Error(event.error || "Assessment failed.");
      if (event.type === "progress") onProgress(event);
      if (event.type === "result") result = event.record;
    }
    try {
      for (;;) {
        const { value, done } = await reader.read();
        pending += done
          ? decoder.decode()
          : decoder.decode(value, { stream: true });
        if (pending.length > 33554432)
          throw Error(
            "Assessment response is too large. Reopen the assessment from history.",
          );
        let i;
        while ((i = pending.indexOf("\n")) >= 0) {
          consume(pending.slice(0, i));
          pending = pending.slice(i + 1);
        }
        if (done) break;
      }
      consume(pending);
      if (!result || !["completed", "partial"].includes(result.processingStatus))
        throw Error(
          "The connection ended before completion. Check assessment history before retrying.",
        );
      return result;
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }
  if (typeof module !== "undefined" && module.exports)
    module.exports = { readAssessment };
  else root.readAssessment = readAssessment;
})(globalThis);
