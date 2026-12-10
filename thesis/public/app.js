const $ = (s) => document.querySelector(s);
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
let report,
  records = [],
  page = 1,
  selected = null;
const labels = ["Present", "Partial", "Absent", "Insufficient Evidence", "Not Assessed"];
const label = (s) => (s === "Partial" ? "Partially Present" : s);
async function api(url, options) {
  const r = await fetch(url, options);
  const d = await r.json();
  if (!r.ok) throw Object.assign(Error(d.error),{status:r.status});
  return d;
}
function options(items) {
  return items
    .map((s) => `<option value="${esc(s)}">${esc(label(s))}</option>`)
    .join("");
}
function navigate() {
  const route = (location.hash.slice(1) || "overview").split("/")[0];
  if (selected && location.hash !== reviewHash()) {
    if (!discardReview()) {history.replaceState(null,"",reviewHash());return;}
    closeAnalystReview();
  }
  document
    .querySelectorAll(".page")
    .forEach((p) => (p.hidden = p.id !== route));
  $("#report").hidden = route !== "results";
  $("#breadcrumb").textContent = route;
  document.querySelectorAll("nav a").forEach((a) => {
    const active = a.dataset.page === route;
    a.classList.toggle("active", active);
    if (active) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  if (
    route === "results" &&
    (!report ||
      (location.hash.split("/")[1] &&
        report.id !== location.hash.split("/")[1]))
  ) {
    $("#report").hidden = true;
    const id = location.hash.split("/")[1];
    if (id)
      api("/api/assessments/" + encodeURIComponent(id))
        .then((r) => {
          if (location.hash.split("/")[1]!==id || !location.hash.startsWith("#results/")) return;
          report = r;
          showReport();
        })
        .catch((e) => {
          if (location.hash.split("/")[1]!==id || !location.hash.startsWith("#results/")) return;
          location.hash = "assessments";
          $("#session-list").textContent = e.message;
        });
    else location.hash = "assessments";
  } else if (route==="results" && location.hash===reviewHash() && !selected) {
    const first = initialAnalystFinding();
    if (first) openAnalystReview(first);
  }
}
window.addEventListener("hashchange", navigate);
document
  .querySelectorAll("[data-new]")
  .forEach((b) => (b.onclick = () => (location.hash = "new")));
$("#toggle-nav").onclick = () => {
  $("#toggle-nav").setAttribute(
    "aria-expanded",
    String(!document.body.classList.toggle("collapsed")),
  );
};
function validateFile() {
  const f = $("#file").files[0];
  $("#file-meta").hidden = !f;
  $("#file-info").textContent = f
    ? `${f.name} · ${(f.size / 1024).toFixed(1)} KB`
    : "";
  return !f
    ? ""
    : !f.size
      ? "File is empty."
      : f.size > 10485760
        ? "Maximum file size is 10 MB."
        : !/\.(pdf|txt)$/i.test(f.name)
          ? "Choose PDF or TXT."
          : "";
}
$("#file").onchange = () =>
  ($("#message").textContent = validateFile() || "Ready.");
$("#remove-file").onclick = () => {
  $("#file").value = "";
  validateFile();
};
$("#sample").onclick = () => {
  $("textarea").value =
    "Access to systems is authorized by managers. Privilege assignments undergo quarterly review. Employees must report every security incident to the response team for escalation. All confidential data must use encryption to protect stored records.";
};

const auditPanel = document.createElement("section");
auditPanel.id = "analysis-progress";
auditPanel.className = "audit-progress";
auditPanel.hidden = true;
auditPanel.setAttribute("aria-label", "Assessment progress");
auditPanel.innerHTML =
  '<div class="sectiontitle"><h3 id="audit-heading" aria-live="polite">Preparing assessment</h3><span id="audit-elapsed" class="muted">0s elapsed</span></div><progress id="audit-indicator" aria-label="Assessment in progress"></progress><p id="audit-detail" role="status"></p><ol id="audit-stages"></ol><p id="audit-count" class="help"></p><ul id="audit-topics"></ul>';
$("#message").before(auditPanel);
const auditStages = [
  ["uploading", "Upload policy"],
  ["extracting", "Read policy"],
  ["saving_document", "Save source"],
  ["auditing", "Audit topics"],
  ["verifying", "Verify evidence"],
  ["saving_findings", "Save results"],
];
let auditTimer, auditStarted, auditState, verifiedTopics, failedTopics;
function beginAudit() {
  clearInterval(auditTimer);
  auditStarted = Date.now();
  auditState = {
    stage: "uploading",
    message: "Uploading the policy and preparing assessment.",
    requirements: [],
  };
  verifiedTopics = new Set();
  failedTopics = new Set();
  auditPanel.hidden = false;
  auditPanel.classList.remove("audit-failed");
  auditPanel.setAttribute("aria-busy", "true");
  $("#audit-indicator").hidden = false;
  $("#audit-elapsed").textContent = "0s elapsed";
  auditTimer = setInterval(
    () =>
      ($("#audit-elapsed").textContent =
        Math.floor((Date.now() - auditStarted) / 1000) + "s elapsed"),
    1000,
  );
  updateAudit(auditState);
}
function updateAudit(event) {
  if (event.stage === "failed")
    event = { ...event, failedAt: auditState?.stage };
  auditState = { ...auditState, ...event };
  if (event.validatedRequirementId)
    verifiedTopics.add(event.validatedRequirementId);
  if (event.verificationStatus === "failed") failedTopics.add(event.currentRequirementId);
  if (event.validatedRequirementId) failedTopics.delete(event.validatedRequirementId);
  if (event.failedRequirementIds) failedTopics = new Set(event.failedRequirementIds);
  const state = auditState,
    finished = state.stage === "completed",
    failed = state.stage === "failed";
  const current = auditStages.findIndex(
    ([id]) => id === (failed ? state.failedAt : state.stage),
  );
  $("#audit-heading").textContent = finished
    ? (failedTopics.size ? "Partial assessment saved" : "Assessment completed")
    : failed
      ? "Assessment stopped"
      : auditStages[current]?.[1] || "Assessment in progress";
  $("#audit-detail").textContent = state.message;
  $("#audit-stages").innerHTML = auditStages
    .map(
      ([id, title], i) =>
        '<li class="' +
        (finished || i < current ? "done" : i === current ? "active" : "") +
        '">' +
        esc(title) +
        "</li>",
    )
    .join("");
  $("#audit-count").textContent = state.requirements?.length
    ? (finished ? (state.verificationSummary?.successfullyAssessed ?? state.requirements.length) : verifiedTopics.size) +
      " / " +
      state.requirements.length +
      " in-scope topics verified"
    : "";
  $("#audit-topics").innerHTML = (state.requirements || [])
    .map((r) => {
      const checked = (finished && !failedTopics.has(r.id)) || verifiedTopics.has(r.id);
      const status = failedTopics.has(r.id) ? "Needs evidence review (retry failed)" : checked
        ? "Verified"
        : failed
          ? "Stopped"
          : state.stage === "auditing"
            ? "Auditing together"
            : state.stage === "verifying"
              ? "Awaiting evidence check"
              : "Pending";
      return (
        '<li class="' +
        (checked ? "done" : "") +
        '"><span>' +
        esc(r.title) +
        " <small>" +
        esc(r.framework) +
        "</small></span><span>" +
        status +
        "</span></li>"
      );
    })
    .join("");
  if (finished || failed) {
    clearInterval(auditTimer);
    $("#audit-indicator").hidden = true;
    auditPanel.setAttribute("aria-busy", "false");
    auditPanel.classList.toggle("audit-failed", failed);
  }
}

$("#form").onsubmit = async (e) => {
  e.preventDefault();
  if ($("#run").disabled) return;
  const error =
    validateFile() ||
    (!$("#file").files.length && $("textarea").value.trim().length < 30
      ? "Provide at least 30 characters of policy text."
      : "");
  if (error) {
    $("#message").textContent = error;
    return;
  }
  $("#run").disabled = true;
  $("#message").textContent = "Processing document and baseline assessment…";
  try {
    beginAudit();
    const response = await fetch("/api/analyze", {
      method: "POST",
      headers: { Accept: "application/x-ndjson" },
      body: new FormData(e.target),
    });
    report = await readAssessment(response, updateAudit);
    updateAudit({
      stage: "completed",
      verificationSummary: report.verificationSummary,
      failedRequirementIds: report.results.filter(f=>f.evidenceVerification?.status==="failed").map(f=>f.id),
      message: report.processingStatus === "partial" ? "Partial assessment saved; evidence failures need review." : "Assessment saved. Opening results.",
    });
    showReport();
    await loadHistory();
    $("#message").textContent = report.processingStatus === "partial" ? "Partial assessment saved. Review evidence verification failures." : "Completed.";
  } catch (err) {
    updateAudit({ stage: "failed", message: err.message });
    $("#message").textContent = "Failed: " + err.message;
    await loadHistory();
  } finally {
    clearInterval(auditTimer);
    $("#run").disabled = false;
  }
};
$("#filter").innerHTML = options(["All results", ...labels, "Evidence Verification Failed"]);
const tools = document.createElement("div");
tools.className = "table-tools";
tools.innerHTML = `<label>Search findings<input id="finding-search" type="search" placeholder="Topic or identifier"></label><label>Framework<select id="finding-framework">${options(["All frameworks", "ISO 27001", "SOC 2"])}</select></label><label>Review status<select id="finding-review">${options(["All reviews", "Pending", "In progress", "Completed", "Overridden"])}</select></label><label>Sort<select id="finding-sort">${options(["Identifier", "Classification"])}</select></label>`;
$("#results").before(tools);
$("#results").after(
  Object.assign(document.createElement("section"), { id: "review-workspace", hidden: true, ariaLabel:"Analyst review workspace" }),
);
for (const id of [
  "finding-search",
  "finding-framework",
  "finding-review",
  "finding-sort",
  "filter",
])
  $("#" + id).oninput = () => {
    page = 1;
    render();
  };
function filtered() {
  const q = $("#finding-search").value.toLowerCase();
  return report.results
    .filter(
      (f) =>
        (!f.applicability || f.applicability.status === "In Scope") &&
        (f.id + " " + f.title).toLowerCase().includes(q) &&
        ($("#filter").value === "All results" ||
          automatedCategory(f) === $("#filter").value) &&
        ($("#finding-framework").value === "All frameworks" ||
          f.framework === $("#finding-framework").value) &&
        ($("#finding-review").value === "All reviews" ||
          analystStatus(f) === $("#finding-review").value),
    )
    .sort((a, b) =>
      $("#finding-sort").value === "Classification"
        ? a.status.localeCompare(b.status)
        : a.id.localeCompare(b.id, undefined, { numeric: true }),
    );
}
function showReport() {
  page = 1;
  selected = null;
  $("#finding-search").value = "";
  $("#filter").value = "All results";
  $("#finding-framework").value = "All frameworks";
  $("#finding-review").value = "All reviews";
  $("#docname").textContent = report.name;
  let scopeSummary = $("#scope-summary");
  if (!scopeSummary) { scopeSummary=document.createElement('section');scopeSummary.id='scope-summary';$('#stats').before(scopeSummary); }
  const scoped=report.results.filter(f=>f.applicability?.status==='In Scope'), excluded=report.results.filter(f=>f.applicability && f.applicability.status!=='In Scope');
  scopeSummary.innerHTML=report.assessmentMode ? '<p class="scope-line">'+esc(report.selectedPolicyType)+' <span class="muted">| '+(report.assessmentMode==='full-framework'?'Full framework coverage':'Policy-specific')+' | '+scoped.length+' applicable'+(excluded.some(f=>f.applicability.status==='Requires Scope Review')?' | Scope review needed':'')+'</span></p><details class="scope-details"><summary>Scope details</summary><p>Detected: '+esc(report.detectedPolicyType)+'; selected: '+esc(report.selectedPolicyType)+'</p><h4>Excluded / requires scope review ('+excluded.length+')</h4>'+excluded.map(f=>'<p><strong>'+esc(f.title)+'</strong>: '+esc(f.applicability.status)+' ? '+esc(f.applicability.reason)+'</p>').join('')+'</details>' : '';
  if (location.hash!==reviewHash()) history.replaceState(null, "", "#results/" + report.id);
  navigate();
  render();
}
function render() {
  if (!report) return;
  $("#report-meta").textContent = [
    report.framework,
    new Date(report.createdAt).toLocaleString(),
    report.methodId === "gemini" ? "AI-assisted review" : "Keyword screening",
    report.processingStatus || "completed",
    ["completed", "partial"].includes(report.processingStatus) ? "" : report.error || "Processing has not completed.",
  ].filter(Boolean).join(" · ");
  const summary=assessmentSummary(report);
  const summaryGroup=(title,rows)=>`<section><h2>${title}</h2><dl>${rows.map(([name,count])=>`<div><dt>${esc(label(name))}</dt><dd>${count}</dd></div>`).join("")}</dl></section>`;
  $("#stats").innerHTML=summaryGroup("Automated assessment",summary.automated)+
    summaryGroup("Analyst review progress",summary.progress)+summaryGroup("Final reviewed coverage",summary.final);
  const summaryInfo=$("#assessment-summary-info") || document.createElement("div");
  summaryInfo.id="assessment-summary-info";
  $("#stats").after(summaryInfo);
  const inScope=findingList();
  const first=inScope.find(finding=>!completedReview(finding)) || inScope[0];
  const failures=inScope.filter(verificationFailed);
  summaryInfo.innerHTML=`<div id="attention"><span>${summary.reviewed} of ${summary.applicable} in-scope findings finalized · ${summary.excluded} outside scope or awaiting scope review</span>
    <button id="review-findings" type="button" ${first?"":"disabled"}>Review findings</button></div>
    <p class="help">Automated results and review progress use in-scope findings as the denominator. Final coverage counts finalized analyst classifications only. Policy coverage describes the document.</p>
    ${failures.length?`<div class="analyst-alert"><strong>${failures.length} evidence verification ${failures.length===1?"failure":"failures"}</strong>
      <p>The automated assessment could not verify its cited evidence against the source document. Manual review is required.</p>
      <details><summary>Technical diagnostics</summary>${failures.map(finding=>`<p>${esc(finding.id)} · ${esc(finding.evidenceVerification.error)} · ${esc(finding.evidenceVerification.retryStatus)} (${esc(finding.evidenceVerification.attempts)} attempts)</p>`).join("")}</details></div>`:""}`;
  $("#review-findings").onclick=event=>openAnalystReview(first,event.currentTarget);
  const rows = filtered();
  const max = Math.max(1, Math.ceil(rows.length / 10));
  page = Math.min(page, max);
  $("#results").innerHTML =
    `<div class="table-scroll"><table><caption>Versioned research checklist; identifiers are internal, not official framework control references.</caption><thead><tr>${["Topic ID", "Requirement topic", "Framework", "Automated classification", "Evidence", "Review status", "Final analyst classification"].map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${
      rows
        .slice((page - 1) * 10, page * 10)
        .map(
          (f) =>
            `<tr data-row="${esc(f.id)}"><td><button class="finding-link" data-finding="${esc(f.id)}">${esc(f.id)}</button></td><td>${esc(f.title)}</td><td>${esc(f.framework)}</td><td><span class="badge ${f.status.replaceAll(" ", "-")}">${f.evidenceVerification?.status === "failed" ? "Evidence Verification Failed" : label(f.status)}</span></td><td>${f.excerpts.length} ${f.excerpts.length === 1 ? "excerpt" : "excerpts"}</td><td>${esc(analystStatus(f))}</td><td>${esc(label(completedReview(f)?.finalClassification || "—"))}</td></tr>`,
        )
        .join("") ||
      '<tr><td colspan="7">No findings match these filters.</td></tr>'
    }</tbody></table></div><div class="pagination"><button id="prev" class="secondary" ${page === 1 ? "disabled" : ""}>Previous</button><span>${rows.length} findings · Page ${page} of ${max}</span><button id="next" class="secondary" ${page === max ? "disabled" : ""}>Next</button></div>`;
  $("#prev").onclick = () => {
    page--;
    render();
  };
  $("#next").onclick = () => {
    page++;
    render();
  };
  for (const button of $("#results").querySelectorAll("[data-finding]"))
    button.onclick=()=>openAnalystReview(report.results.find(finding=>finding.id===button.dataset.finding),button);
}

const historyTools = document.createElement("div");
historyTools.className = "table-tools";
historyTools.innerHTML = `<label>Search documents<input id="history-search" type="search"></label><label>Framework<select id="history-framework">${options(["All frameworks", "ISO 27001", "SOC 2"])}</select></label><label>Status<select id="history-status">${options(["All statuses", "Review pending", "Reviewed", "processing", "partial", "failed"])}</select></label>`;
$("#session-list").before(historyTools);
for (const id of ["history-search", "history-framework", "history-status"])
  $("#" + id).oninput = renderHistory;
function renderHistory() {
  const rows = records.filter(
    (r) =>
      r.name.toLowerCase().includes($("#history-search").value.toLowerCase()) &&
      ($("#history-framework").value === "All frameworks" ||
        r.framework.includes($("#history-framework").value)) &&
      ($("#history-status").value === "All statuses" ||
        r.status === $("#history-status").value),
  );
  for (const [id, list] of [
    ["session-list", rows],
    ["recent", records.slice(0, 5)],
  ]) {
    const el = $("#" + id);
    el.classList.remove("empty");
    el.innerHTML =
      list
        .map(
          (r) =>
            `<div class="history-row"><div><strong>${esc(r.name)}</strong><p>${esc(r.framework)} · ${esc(r.category)} · ${new Date(r.createdAt).toLocaleString()}<br>${esc(r.status)} · ${r.reviewed}/${r.count} findings reviewed</p></div><button data-open="${r.id}" class="secondary">Open assessment</button></div>`,
        )
        .join("") || "<p>No saved assessments match.</p>";
  }
  document.querySelectorAll("[data-open]").forEach(
    (b) =>
      (b.onclick = async () => {
        b.disabled = true;
        try {
          report = await api("/api/assessments/" + b.dataset.open);
          showReport();
        } catch (e) {
          b.textContent = e.message;
          b.disabled = false;
        }
      }),
  );
}
async function loadHistory() {
  try {
    records = await api("/api/assessments");
    renderHistory();
  } catch (e) {
    $("#session-list").textContent = e.message;
    $("#recent").textContent = e.message;
  }
}
$("#json").onclick = () => {
  location.href = "/api/assessments/" + report.id + "/export";
};
window.PolicyWorkspace.ready.then(navigate);
loadHistory();
lucide.createIcons();

async function loadMethods() {
  try {
    const methods = await api("/api/methods"),
      g = methods.find((m) => m.id === "gemini");
    const option = $('#method option[value="gemini"]');
    option.disabled = !g?.available;
    option.textContent = g?.available
      ? "Gemini AI review (" + g.model + ")"
      : "Gemini AI review (API key required)";
    if (g?.available) $("#method").value = "gemini";
    const help = () =>
      ($("#method-help").textContent =
        $("#method").value === "gemini"
          ? "Sends extracted policy text to Google Gemini. AI judgments and exact quoted evidence are saved for expert review. Requests may incur provider charges."
          : g?.available
            ? "Keyword screening runs locally without sending policy text to an AI provider."
            : "Keyword screening runs locally. To enable Gemini, set GEMINI_API_KEY in .env.local and restart the server.");
    $("#method").onchange = help;
    help();
  } catch (e) {
    $("#method-help").textContent =
      "Could not load AI availability: " + e.message;
  }
}
loadMethods();

