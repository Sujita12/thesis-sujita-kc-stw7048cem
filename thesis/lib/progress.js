function createProgress(req, res) {
  const enabled = String(req.headers.accept || "").includes(
    "application/x-ndjson",
  );
  let timer;
  function write(event) {
    if (!enabled || res.destroyed || res.writableEnded) return;
    if (!res.headersSent) {
      res
        .status(200)
        .set({
          "Content-Type": "application/x-ndjson; charset=utf-8",
          "Cache-Control": "no-store, no-transform",
          "X-Accel-Buffering": "no",
        });
      res.flushHeaders();
      timer = setInterval(() => {
        if (!res.destroyed && !res.writableEnded)
          res.write(JSON.stringify({ type: "heartbeat" }) + "\n");
      }, 15000);
      timer.unref();
      res.once("close", () => clearInterval(timer));
    }
    res.write(
      JSON.stringify({ ...event, timestamp: new Date().toISOString() }) + "\n",
    );
  }
  return {
    send(data) {
      write({ type: "progress", ...data });
    },
    finish(record) {
      if (!enabled) return res.json(record);
      write({ type: "result", record });
      clearInterval(timer);
      res.end();
    },
    fail(e) {
      if (!enabled || !res.headersSent) return false;
      write({
        type: "error",
        error:
          e.publicMessage ||
          ([400, 422].includes(e.status)
            ? e.message
            : "Assessment failed. Check assessment history before retrying."),
        status: e.status || 503,
      });
      clearInterval(timer);
      res.end();
      return true;
    },
  };
}
module.exports = { createProgress };
