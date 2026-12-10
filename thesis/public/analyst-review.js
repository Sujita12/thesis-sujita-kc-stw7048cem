const {verificationFailed,verifiedCriterion,completionIssue,inReviewScope,completedReview,analystStatus,automatedCategory,assessmentSummary}=PolicyReviewSummary;

let analystDraft, reviewBaseline, savingAnalystReview = false;
let activeCriterion = null, sourceSection = 0, activeEvidence = null;
let reviewLauncher = null, sourceSelection = null, sourceExpanded = false;
let findingSearch="", findingStatusFilter="All findings", reviewOrder=[];
const attentionOrder=finding=>completedReview(finding)?2:verificationFailed(finding)?0:1;
const findingList = () => report.results.filter(inReviewScope).sort((a,b)=>attentionOrder(a)-attentionOrder(b));
const reviewHash = () => "#results/"+report.id+"/review";
const reviewDirty = () => !!analystDraft && JSON.stringify(analystDraft)!==reviewBaseline;
function discardReview() {
  return !savingAnalystReview && (!reviewDirty() || window.confirm("Discard unsaved review changes?"));
}
window.addEventListener("beforeunload",event=>{
  if (reviewDirty() || savingAnalystReview) {
    event.preventDefault();
    event.returnValue="";
  }
});

function openAnalystReview(finding, launcher) {
  if (!finding || !discardReview()) return;
  if (launcher) reviewLauncher = launcher;
  if (!selected) reviewOrder=findingList().map(row=>row.id);
  if (location.hash!==reviewHash()) history.pushState(null,"",reviewHash());
  chooseFinding(finding);
  $("#analyst-finding-title").focus();
}
function initialAnalystFinding() {
  const last=window.sessionStorage?.getItem("policylens.review."+report.id);
  return findingList().find(finding=>finding.id===last) ||
    findingList().find(finding=>!completedReview(finding)) || findingList()[0];
}
function leaveAnalystReview() {
  if (!discardReview()) return;
  history.replaceState(null,"","#results/"+report.id);
  closeAnalystReview();
  (reviewLauncher?.isConnected ? reviewLauncher : $("#review-findings"))?.focus();
}
function closeAnalystReview() {
  selected = null;
  analystDraft = null;
  reviewOrder=[];
  findingSearch="";
  findingStatusFilter="All findings";
  $("#review-workspace").hidden=true;
  $("#review-workspace").replaceChildren();
  document.body.classList.remove("analyst-review-open");
}
function chooseFinding(finding) {
  selected = finding;
  window.sessionStorage?.setItem("policylens.review."+report.id,finding.id);
  sourceExpanded=false;
  const saved = finding.analystDraft || finding.analystReview;
  const historical=completedReview(finding)?.finalClassification;
  analystDraft = {
    revision:finding.analystReviewHistory?.[0]?.id || null,
    finalClassification:saved ? (saved.status==="Completed" && !saved.overridden ? null : saved.finalClassification)
      : labels.slice(0,-1).includes(historical) ? historical : null,
    justification:saved?.justification ?? completedReview(finding)?.explanation ?? "",
    notes:saved?.notes ?? finding.decision?.notes ?? "",
    evidence:structuredClone(saved?.evidence || []),
    criteria:structuredClone(saved?.criteria || (finding.criterionAssessments || []).flatMap(criterion=>{
      const entry=criterion.reviewHistory?.[0];
      return entry?[{id:criterion.id,status:entry.status,reason:entry.reason,evidence:[]}]:[];
    })),
  };
  reviewBaseline = JSON.stringify(analystDraft);
  activeCriterion = finding.criterionAssessments?.[0]?.id || null;
  activeEvidence = finding.criterionAssessments?.[0]?.evidence?.[0] || finding.excerpts?.[0] || null;
  sourceSection = Math.max(0,report.source.sections.findIndex(section=>section.sectionId===activeEvidence?.sectionId));
  renderAnalystReview();
}
function suggestedClassification() {
  const criteria = selected.criterionAssessments || [];
  const validated=criteria.some(criterion=>verifiedCriterion(selected,criterion));
  if (!criteria.length || (!validated && !analystDraft.criteria.some(row=>row.status))) return null;
  return classifyPolicyCriteria(criteria.map(criterion=>{
    const edit = analystDraft.criteria.find(row=>row.id===criterion.id);
    return edit?.status ? {status:edit.status,conflict:false} : verifiedCriterion(selected,criterion) ? criterion : {status:"Unverified"};
  }));
}
function criterionEdit(id) {
  const existing = analystDraft.criteria.find(row=>row.id===id);
  if (existing) return existing;
  const edit = {id,status:null,reason:"",evidence:[]};
  analystDraft.criteria.push(edit);
  return edit;
}

function renderAnalystReview() {
  const finding = selected;
  const container = $("#review-workspace");
  const writable = window.PolicyWorkspace?.canReview();
  const all = reviewOrder.map(id=>report.results.find(row=>row.id===id)).filter(Boolean);
  const index = all.indexOf(finding);
  const finished = all.filter(completedReview).length;
  const pending = all.filter(row=>analystStatus(row)==="Pending").length;
  const failed = verificationFailed(finding);
  const criteria = finding.criterionAssessments || [];
  container.hidden=false;
  document.body.classList.add("analyst-review-open");
  container.innerHTML=`
    <div class="analyst-top"><strong>PolicyLens</strong><span>Analyst review</span><span class="analyst-account">${esc(window.PolicyWorkspace?.reviewIdentity())}</span>
      <button type="button" id="analyst-widen-source" aria-pressed="false">Wider source panel</button></div>
    <div class="analyst-mobile" aria-label="Review panels">
      <button type="button" data-panel="findings" aria-pressed="false">Findings</button>
      <button type="button" data-panel="assessment" aria-pressed="true">Assessment</button>
      <button type="button" data-panel="source" aria-pressed="false">Source</button>
    </div>
    <div class="analyst-columns">
      <section class="analyst-panel" data-region="findings" aria-labelledby="analyst-list-title">
        <div class="analyst-list-controls"><h2 id="analyst-list-title">Findings</h2>
        <p class="analyst-document" title="${esc(report.name)}">${esc(report.name)}</p>
        <progress max="${all.length || 1}" value="${finished}" aria-label="Review completion"></progress>
        <p class="help">${finished} of ${all.length} completed · ${pending} pending · ${all.filter(row=>row.analystDraft).length} drafts</p>
        <label>Search findings<input id="analyst-find-search" type="search" placeholder="Title, framework or ID"></label>
        <label>Review status<select id="analyst-find-filter">${options(["All findings","Pending review","Completed","Evidence verification failed","Analyst overrides"])}</select></label></div>
        <div id="analyst-finding-list"></div>
      </section>
      <section class="analyst-panel is-active" data-region="assessment" aria-labelledby="analyst-finding-title">
        <div class="analyst-heading"><p class="analyst-kicker">${esc(finding.framework)} / ${esc(finding.id)}</p>
        <h1 id="analyst-finding-title" tabindex="-1">${esc(finding.title)}</h1></div>
        <dl class="analyst-states">
          <div><dt>Automated execution</dt><dd>${failed?"Evidence verification failed":report.processingStatus==="failed"?"Assessment failed":finding.status==="Not Assessed"?"Not assessed":"Assessed"}</dd></div>
          <div><dt>Evidence verification</dt><dd>${failed?"Failed":finding.evidenceVerification?.status==="verified"?"Verified":finding.status==="Not Assessed"?"Not assessed":"No verification recorded"}</dd></div>
          <div><dt>Automated classification</dt><dd>${failed?"Unclassified":esc(label(finding.status))}</dd></div>
          <div><dt>Saved analyst classification</dt><dd>${esc(label(completedReview(finding)?.finalClassification || "Pending"))}</dd></div>
          <div><dt>Review status</dt><dd>${esc(analystStatus(finding))}</dd></div>
        </dl>
        ${failed?'<p class="analyst-alert">Automated evidence could not be verified. Manual assessment is required.</p>':""}
        <p>${esc(finding.description)}</p>
        <div class="analyst-criterion-heading"><h2>Criterion assessment</h2>
          ${writable && criteria.some(criterion=>verifiedCriterion(finding,criterion))?'<button type="button" class="secondary" id="analyst-accept-verified">Accept verified suggestions</button>':""}</div>
        <p class="help">Confirm verified suggestions or assess each required criterion. Open its source to inspect citations and attach additional evidence.</p>
        ${criteria.length?`<div class="table-scroll" tabindex="0" aria-label="Criterion assessment table"><table class="analyst-criteria">
          <thead><tr>${["Assessment criterion","Automated decision","Analyst decision","Supporting evidence","Actions"].map(title=>`<th scope="col">${title}</th>`).join("")}</tr></thead>
          <tbody>${criteria.map((criterion,i)=>{
            const verified=verifiedCriterion(finding,criterion);
            return `<tr data-criterion="${i}"><th scope="row">${esc(criterion.description)}<div data-criterion-state></div></th>
              <td>${failed?"Verification failed":verified?esc(criterion.status):criterion.conflict?"Conflicting evidence":criterion.status==="Unverified"?"Unverified":"Not verified"}</td>
              <td><select data-criterion-status aria-label="Analyst decision for ${esc(criterion.description)}" ${writable?"":"disabled"}>${options(["Pending", "Supported","Partially Supported","Unverified","Contradicted"])}</select></td>
              <td><button class="finding-link" type="button" data-criterion-source>View source</button><div data-reference-count></div><div data-manual-references></div></td>
              <td><details class="criterion-reason"><summary>${writable?"Justification":"View justification"}</summary>
              <textarea data-criterion-reason maxlength="10000" rows="2" aria-label="Justification for ${esc(criterion.description)}" ${writable?"":"readonly"}></textarea></details><div data-reason-preview></div></td></tr>`;
          }).join("")}</tbody></table></div>`:"<p>No criterion definitions were recorded for this finding.</p>"}
        <div class="analyst-decision">
          <div><h2>Overall decision</h2><p>Suggested classification <strong id="analyst-suggestion"></strong></p></div>
          <label>Final analyst classification<select id="analyst-final" ${writable?"":"disabled"}>${options(["Select classification",...labels.slice(0,-1)])}</select></label>
          <button type="button" class="finding-link" id="analyst-use-suggestion" hidden>Use suggested classification</button>
          <label id="analyst-override-field">Override justification<textarea id="analyst-override" maxlength="10000" rows="2" ${writable?"":"readonly"}>${esc(analystDraft.justification)}</textarea></label>
          <label>Review notes<textarea id="analyst-notes" maxlength="10000" rows="2" ${writable?"":"readonly"}>${esc(analystDraft.notes)}</textarea></label>
        </div>
        <details><summary>Automated rationale and technical diagnostics</summary>
          <p>${esc(finding.explanation)}</p>
          ${finding.archivedCriterionAssessments?"<p>The archived record has no validated automated criterion payload.</p>":""}
          <pre>${esc(JSON.stringify({originalPrediction:finding.originalModelPrediction,originalRationale:finding.originalModelExplanation,verification:finding.evidenceVerification,analysis:finding.analysisMetadata},null,2))}</pre>
        </details>
        <details><summary>Review history</summary>
          ${[...(finding.analystReviewHistory || []),...(finding.reviewHistory || [])].length?
            '<ul>'+[...(finding.analystReviewHistory || []),...(finding.reviewHistory || [])].map(row=>`<li>${esc(row.status)} · ${esc(row.reviewerIdentifier || "Reviewer unrecorded")} · ${esc(new Date(row.timestamp).toLocaleString())} · ${esc(label(row.finalClassification || "No final classification"))}${row.justification || row.explanation ? '<p>'+esc(row.justification || row.explanation)+'</p>':''}${row.criteria?.length?'<ul>'+row.criteria.map(criterion=>`<li>${esc(criterion.id)} · ${esc(criterion.status)} · ${esc(criterion.reason)} ${criterion.evidence.map(ref=>`<q>${esc(ref.text)}</q>`).join(" ")}</li>`).join("")+'</ul>':''}</li>`).join("")+'</ul>':"<p>No reviews recorded.</p>"}
        </details>
        <div id="analyst-remediation"></div>
      </section>
      <section class="analyst-panel" data-region="source" aria-labelledby="analyst-source-title">
        <h2 id="analyst-source-title">Source policy</h2>
        <div id="analyst-original"></div>
        <label>Search source<input id="analyst-source-search" type="search" placeholder="Exact words or phrase"></label>
        <button id="analyst-find-source" class="secondary" type="button">Find next match</button>
        <label>Page / section<select id="analyst-section"></select></label>
        <div id="analyst-source-links"></div>
        ${writable?`<div id="analyst-attach-action" hidden><span id="analyst-attach-target"></span>
          <button type="button" class="secondary" id="analyst-attach">Attach selected evidence</button></div>`:""}
        <div id="analyst-source-context"></div>
        <button type="button" id="analyst-expand-source" class="secondary" aria-expanded="false">Show surrounding context</button>
        <p id="analyst-source-status" role="status"></p>
      </section>
    </div>
    <div class="analyst-actions">
      <button type="button" class="secondary" id="analyst-return">Return to assessment</button>
      <button type="button" class="secondary" id="analyst-prev" ${index===0?"disabled":""}>Previous finding</button>
      <button type="button" class="secondary" id="analyst-next" ${index===all.length-1?"disabled":""}>Next finding</button>
      ${writable?`<button type="button" class="secondary" id="analyst-save-draft">Save draft</button>
        <button type="button" class="secondary" id="analyst-save">Save review</button>
        <button type="button" id="analyst-save-next" >${index===all.length-1?"Complete review":"Save and next"}</button>`:""}
      <button type="button" class="secondary" id="analyst-reload" hidden>Load latest review</button>
      <span class="help" id="analyst-save-status" role="status"></span><span class="help" id="analyst-readiness"></span>
    </div>`;
  const switchPanel = name=>{
    for (const element of container.querySelectorAll("[data-region]")) element.classList.toggle("is-active",element.dataset.region===name);
    for (const button of container.querySelectorAll("[data-panel]")) button.setAttribute("aria-pressed",String(button.dataset.panel===name));
  };
  for (const button of container.querySelectorAll("[data-panel]")) button.onclick=()=>switchPanel(button.dataset.panel);
  const widen=$("#analyst-widen-source");
  widen.setAttribute("aria-pressed",String(container.classList.contains("analyst-source-wide")));
  widen.onclick=()=>widen.setAttribute("aria-pressed",String(container.classList.toggle("analyst-source-wide")));
  const go = row=>{if(row && discardReview()){chooseFinding(row);$("#analyst-finding-title").focus();}};
  $("#analyst-return").onclick=leaveAnalystReview;
  $("#analyst-reload").onclick=async()=>{
    if (!discardReview()) return;
    const id=report.id;
    try {
      const fresh=await api("/api/assessments/"+encodeURIComponent(id));
      if (selected!==finding || report.id!==id) return;
      report=fresh;
      render();
      const latest=findingList().find(row=>row.id===finding.id);
      if (latest) {chooseFinding(latest);$("#analyst-finding-title").focus();}
      else leaveAnalystReview();
    } catch(error) {$("#analyst-save-status").textContent=error.message;}
  };
  $("#analyst-prev").onclick=()=>go(all[index-1]);
  $("#analyst-next").onclick=()=>go(all[index+1]);
  $("#analyst-find-search").value=findingSearch;
  $("#analyst-find-filter").value=findingStatusFilter;
  $("#analyst-find-search").oninput=event=>{findingSearch=event.target.value;renderAnalystFindings(go);};
  $("#analyst-find-filter").onchange=event=>{findingStatusFilter=event.target.value;renderAnalystFindings(go);};
  renderAnalystFindings(go);
  for (const row of container.querySelectorAll("[data-criterion]")) {
    const criterion = criteria[Number(row.dataset.criterion)];
    const select = row.querySelector("[data-criterion-status]");
    select.options[0].textContent=verifiedCriterion(finding,criterion) ? "Suggested: "+criterion.status : "Manual review required";
    row.querySelector("textarea").value=analystDraft.criteria.find(item=>item.id===criterion.id)?.reason || "";
    select.onchange=()=>{
      const edit=criterionEdit(criterion.id);
      edit.status=select.value==="Pending"?null:select.value;
      updateSuggestion();
    };
    row.querySelector("textarea").oninput=event=>{criterionEdit(criterion.id).reason=event.target.value;updateSuggestion();};
    row.querySelector("[data-criterion-source]").onclick=()=>{
      activeCriterion=criterion.id;
      const ref=criterion.evidence?.[0] || analystDraft.criteria.find(item=>item.id===criterion.id)?.evidence[0];
      if (ref) selectAnalystEvidence(ref);
      else {activeEvidence=null;renderAnalystSource();}
      switchPanel("source");
      $("#analyst-source-search").focus();
    };
  }

  $("#analyst-final").onchange=event=>{
    const value=event.target.value;
    analystDraft.finalClassification=labels.slice(0,-1).includes(value) && value!==reviewBaselineClassification()?value:null;
    updateSuggestion();
  };
  $("#analyst-use-suggestion").onclick=()=>{analystDraft.finalClassification=null;updateSuggestion();};
  $("#analyst-override").oninput=event=>{analystDraft.justification=event.target.value;updateSuggestion();};
  $("#analyst-notes").oninput=event=>{analystDraft.notes=event.target.value;updateSuggestion();};
  updateSuggestion();
  if (writable) {
    $("#analyst-save-draft").onclick=()=>persistAnalystReview("Draft");
    $("#analyst-save").onclick=()=>persistAnalystReview("Completed");
    $("#analyst-save-next").onclick=()=>persistAnalystReview("Completed",all[index+1]);
    const accept=$("#analyst-accept-verified");
    if(accept) accept.onclick=()=>{
      for(const criterion of criteria) {
        const existing=analystDraft.criteria.find(row=>row.id===criterion.id);
        if(!existing?.status && verifiedCriterion(finding,criterion)) criterionEdit(criterion.id).status=criterion.status;
      }
      updateSuggestion();
    };
    $("#analyst-attach").onpointerdown=event=>event.preventDefault();
    $("#analyst-attach").onclick=attachAnalystEvidence;
  }
  const sectionSelect=$("#analyst-section");
  sectionSelect.innerHTML=report.source.sections.map((section,i)=>`<option value="${i}">${esc(section.page==null?"Section "+(i+1):"Page "+section.page)}${section.section?" · "+esc(section.section):""}</option>`).join("");
  sectionSelect.onchange=()=>{sourceSection=Number(sectionSelect.value);activeEvidence=null;renderAnalystSource();};
  $("#analyst-find-source").onclick=searchAnalystSource;
  $("#analyst-source-search").onkeydown=event=>{if(event.key==="Enter") searchAnalystSource();};
  $("#analyst-expand-source").onclick=()=>{sourceExpanded=!sourceExpanded;renderAnalystSource();};
  renderAnalystSource();
  window.PolicyWorkspace?.populateControl($("#analyst-remediation"),report,finding);
}

function renderAnalystFindings(go) {
  const query=$("#analyst-find-search").value.trim().toLowerCase();
  const filter=$("#analyst-find-filter").value;
  const matches=finding=>filter==="All findings" ||
    (filter==="Pending review" && !completedReview(finding)) ||
    (filter==="Completed" && !!completedReview(finding)) ||
    (filter==="Evidence verification failed" && verificationFailed(finding)) ||
    (filter==="Analyst overrides" && (completedReview(finding)?.overridden || analystStatus(finding)==="Overridden"));
  const visible=findingList().filter(finding=>finding===selected || (
    (finding.id+" "+finding.framework+" "+finding.title).toLowerCase().includes(query) &&
    matches(finding)));
  $("#analyst-finding-list").innerHTML=visible.map((finding,i)=>`<button type="button" data-choice="${i}" ${finding===selected?'aria-current="true"':""}>
    <span>${esc(finding.framework)} / ${esc(finding.id)}</span><strong>${esc(finding.title)}</strong>
    <span>${esc(analystStatus(finding))}${verificationFailed(finding)?" · Verification failed":""}</span></button>`).join("") || "<p>No matching findings.</p>";
  for (const button of $("#analyst-finding-list").querySelectorAll("[data-choice]"))
    button.onclick=()=>go(visible[Number(button.dataset.choice)]);
  $("#analyst-finding-list [aria-current=true]")?.scrollIntoView?.({block:"nearest"});
}

function reviewBaselineClassification() {
  return suggestedClassification() || (labels.slice(0,-1).includes(selected.status)?selected.status:null);
}
function updateSuggestion() {
  const suggestion=suggestedClassification();
  const baseline=reviewBaselineClassification();
  const final=analystDraft.finalClassification || baseline;
  const overridden=!!final && final!==baseline;
  $("#analyst-suggestion").textContent=label(suggestion || "Pending criterion assessment");
  $("#analyst-final").value=final || "Select classification";
  $("#analyst-override-field").hidden=!overridden;
  $("#analyst-use-suggestion").hidden=!overridden || !baseline || !window.PolicyWorkspace?.canReview();
  for (const row of document.querySelectorAll("[data-criterion]")) {
    const definition=selected.criterionAssessments[Number(row.dataset.criterion)];
    const edit=analystDraft.criteria.find(item=>item.id===definition.id);
    const verified=verifiedCriterion(selected,definition);
    row.querySelector("select").value=edit?.status || "Pending";
    const state=edit?.status?(verified && edit.status!==definition.status?"Overridden":"Confirmed"):
      verified?"Awaiting confirmation":"Manual review required";
    row.querySelector("[data-criterion-state]").textContent=state;
    row.dataset.reviewState=state;
    row.querySelector("[data-reason-preview]").textContent=edit?.reason || "";
    row.querySelector("[data-reference-count]").textContent=(definition.evidence?.length || 0)+" automated · "+(edit?.evidence.length || 0)+" manual";
    row.querySelector("[data-manual-references]").innerHTML=(edit?.evidence || []).map(ref=>
      `<q class="analyst-inline-evidence" title="${esc(ref.text)}">${esc(ref.text)}</q>`).join("");
  }
  if (!window.PolicyWorkspace?.canReview()) return;
  const issue=completionIssue(selected,analystDraft.criteria,final,baseline,analystDraft.justification);
  $("#analyst-readiness").textContent=(reviewDirty()?"Unsaved changes. ":"")+(issue || "Ready to complete.");
  if ($("#analyst-save-status").dataset.validation) {
    $("#analyst-save-status").textContent="";
    delete $("#analyst-save-status").dataset.validation;
  }
}

function selectAnalystEvidence(ref) {
  const index=report.source.sections.findIndex(section=>section.sectionId===ref.sectionId);
  if (index<0) return;
  sourceSection=index;
  activeEvidence=ref;
  renderAnalystSource();
}
function renderAnalystSource() {
  const section=report.source.sections[sourceSection];
  const criterion=(selected.criterionAssessments || []).find(row=>row.id===activeCriterion);
  const references=[
    ...(criterion?.evidence?.length ? criterion.evidence : selected.excerpts || []).map(ref=>({ref,kind:"Automated"})),
    ...(activeCriterion ? analystDraft.criteria.find(row=>row.id===activeCriterion)?.evidence || [] : analystDraft.evidence).map(ref=>({ref,kind:"Manual"})),
  ];
  const original="/api/assessments/"+encodeURIComponent(report.id)+"/source";
  const originalUrl=original+(section?.page && report.source.fileType==="pdf"?"#page="+section.page:"");
  const originalPanel=$("#analyst-original");
  originalPanel.innerHTML=report.source.hasOriginal
    ? `<a href="${originalUrl}" target="_blank" rel="noopener">Open original document</a>`
    : '<p class="help">Original file unavailable.</p>';
  $("#analyst-source-links").innerHTML=`<h3>${criterion?"Criterion evidence":"Finding evidence"}</h3>
    ${criterion?`<p class="help">${esc(criterion.description)}</p>`:""}
    ${criterion?.question && report.methodId==="gemini" && !verificationFailed(selected)
      ? `<p class="help">${esc(criterion.question)}</p>`:""}
    ${references.map(({ref,kind},i)=>`<div class="analyst-reference">
      <button type="button" class="finding-link" data-evidence="${i}">${kind} · ${ref.page==null?"Section evidence":"Page "+esc(ref.page)}</button>
      <q>${esc(ref.text || report.source.text.slice(ref.start,ref.end))}</q>
      ${kind==="Manual" && window.PolicyWorkspace?.canReview()?`<button type="button" class="finding-link" data-remove="${i}">Remove reference</button>`:""}
    </div>`).join("") || "<p>No source references for this selection.</p>"}`;
  for (const button of $("#analyst-source-links").querySelectorAll("[data-evidence]"))
    button.onclick=()=>selectAnalystEvidence(references[Number(button.dataset.evidence)].ref);
  for (const button of $("#analyst-source-links").querySelectorAll("[data-remove]"))
    button.onclick=()=>{
      const ref=references[Number(button.dataset.remove)].ref;
      const edit=activeCriterion ? criterionEdit(activeCriterion) : analystDraft;
      edit.evidence=edit.evidence.filter(item=>item!==ref);
      updateSuggestion();
      renderAnalystSource();
    };
  sourceSelection=null;
  if ($("#analyst-attach-action")) $("#analyst-attach-action").hidden=true;
  $("#analyst-section").value=String(sourceSection);
  $("#analyst-section").disabled=!section;
  let context=esc(section?.text || "No selectable text is available. Scanned pages require OCR before passages can be attached.");
  let contextStart=0, canExpand=false;
  const ref=activeEvidence;
  if (section && ref?.sectionId===section.sectionId && Number.isInteger(ref.start) && Number.isInteger(ref.end) &&
      ref.start>=section.start && ref.end<=section.end && ref.start<ref.end &&
      report.source.text.slice(ref.start,ref.end)===ref.text) {
    const start=ref.start-section.start,end=ref.end-section.start;
    canExpand=start>300 || section.text.length-end>300;
    contextStart=sourceExpanded?0:Math.max(0,start-300);
    const contextEnd=sourceExpanded?section.text.length:Math.min(section.text.length,end+300);
    context=esc(section.text.slice(contextStart,start))+"<mark>"+esc(ref.text)+"</mark>"+esc(section.text.slice(end,contextEnd));
  }
  $("#analyst-source-context").innerHTML=`<p class="help">${section?.page!=null?"Page "+section.page+" · ":""}${section?"Section "+(sourceSection+1):""}</p><div class="analyst-source-text" tabindex="0" data-offset="${contextStart}" aria-label="Selectable policy text">${context}</div>`;
  const expand=$("#analyst-expand-source");
  expand.hidden=!canExpand;
  expand.textContent=sourceExpanded?"Show excerpt":"Show surrounding context";
  expand.setAttribute("aria-expanded",String(sourceExpanded));
}
function searchAnalystSource() {
  const query=$("#analyst-source-search").value.trim();
  const sections=report.source.sections;
  if (!query || !sections.length) return;
  for(let step=0;step<=sections.length;step++) {
    const section=sections[(sourceSection+step)%sections.length];
    const startAt=step===0 && activeEvidence?.sectionId===section.sectionId?activeEvidence.end-section.start:0;
    const pattern=new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),"ig");
    pattern.lastIndex=startAt;
    const match=pattern.exec(section.text);
    if (!match) continue;
    const offset=match.index;
    const start=section.start+offset;
    selectAnalystEvidence({sectionId:section.sectionId,start,end:start+query.length,text:section.text.slice(offset,offset+query.length)});
    $("#analyst-source-context mark")?.scrollIntoView?.({block:"nearest"});
    $("#analyst-source-status").textContent="Match highlighted.";
    return;
  }
  $("#analyst-source-status").textContent="No matching passage found.";
}
function captureAnalystSelection() {
  const action=$("#analyst-attach-action"), viewer=$("#analyst-source-context .analyst-source-text");
  if (!action || !viewer || !selected) return;
  const section=report.source.sections[sourceSection], selection=window.getSelection();
  if (!section || !selection?.rangeCount || selection.isCollapsed ||
      !viewer.contains(selection.anchorNode) || !viewer.contains(selection.focusNode)) return;
  const range=selection.getRangeAt(0), prefix=document.createRange();
  prefix.selectNodeContents(viewer);
  prefix.setEnd(range.startContainer,range.startOffset);
  const text=range.toString(), start=section.start+Number(viewer.dataset.offset)+prefix.toString().length;
  const end=start+text.length;
  if (!text.trim() || text.length>4000 || report.source.text.slice(start,end)!==text) {
    sourceSelection=null;
    action.hidden=true;
    $("#analyst-source-status").textContent="Select up to 4,000 characters within one source section.";
    return;
  }
  sourceSelection={sectionId:section.sectionId,page:section.page,start,end,text};
  const criterion=(selected.criterionAssessments || []).find(row=>row.id===activeCriterion);
  $("#analyst-attach-target").textContent="Attach to "+(criterion?.description || selected.title);
  action.hidden=false;
}
document.addEventListener("selectionchange",captureAnalystSelection);

function attachAnalystEvidence() {
  const ref=sourceSelection;
  if (!ref) return;
  const message=$("#analyst-source-status");
  const edit=activeCriterion ? criterionEdit(activeCriterion) : analystDraft;
  if (edit.evidence.length>=10) {message.textContent="Attach up to 10 manual references.";return;}
  if (!edit.evidence.some(item=>item.sectionId===ref.sectionId && item.start===ref.start && item.end===ref.end)) edit.evidence.push(ref);
  updateSuggestion();
  selectAnalystEvidence(ref);
  message.textContent="Passage attached. Save the review or draft to keep it.";
}

async function persistAnalystReview(status,next) {
  if (savingAnalystReview) return;
  const baseline=reviewBaselineClassification();
  const issue=status==="Completed" && completionIssue(selected,analystDraft.criteria,analystDraft.finalClassification || baseline,baseline,analystDraft.justification);
  if (issue) {
    $("#analyst-save-status").textContent=issue;
    $("#analyst-save-status").dataset.validation="true";
    $("#analyst-readiness").textContent=reviewDirty()?"Unsaved changes.":"";
    return;
  }
  const finding=selected;
  savingAnalystReview=true;
  const container=$("#review-workspace");
  container.inert=true;
  $("#analyst-save-status").textContent="Saving review…";
  try {
    const offsets=items=>items.map(({sectionId,start,end})=>({sectionId,start,end}));
    const updated=await api("/api/assessments/"+encodeURIComponent(report.id)+"/findings/"+encodeURIComponent(finding.id)+"/analyst-review",{
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...analystDraft,status,evidence:offsets(analystDraft.evidence),
        criteria:analystDraft.criteria.map(row=>({...row,evidence:offsets(row.evidence)}))}),
    });
    report.results[report.results.indexOf(finding)]=updated;
    chooseFinding(next || updated);
    render();
    loadHistory();
    const total=findingList().length, completed=findingList().filter(completedReview).length;
    $("#analyst-save-status").textContent=status==="Draft"?"Draft saved.":completed===total
      ? `Assessment review complete. ${completed} of ${total} findings finalized.`:"Review saved.";
    container.inert=false;
    (next ? $("#analyst-finding-title") : $(status==="Draft"?"#analyst-save-draft":"#analyst-save"))?.focus();
  } catch(error) {
    $("#analyst-save-status").textContent=error.message;
    if(error.status===409) $("#analyst-reload").hidden=false;
  } finally {
    savingAnalystReview=false;
    container.inert=false;
  }
}
