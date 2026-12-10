const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const {parseHTML}=require("linkedom");
const summary=require("../public/review-summary");
const labels=summary.automatedLabels;
const classifyPolicyCriteria=require("../public/criterion-classification");

function harness() {
  const {window,document}=parseHTML('<html><body><section id="review-workspace" hidden></section></body></html>');
  Object.defineProperty(window.HTMLSelectElement.prototype,"value",{configurable:true,
    get(){return this.querySelector("option[selected]")?.value || this.querySelector("option")?.value || "";},
    set(value){for(const option of this.querySelectorAll("option")) option.toggleAttribute("selected",option.value===value);},
  });
  const text="Introductory context. Approval is required. Additional context.";
  const quote="Approval is required.";
  const start=text.indexOf(quote);
  const ref={sectionId:"source-1",page:2,text:quote,start,end:start+quote.length};
  const finding={id:"A1",title:"Access approval",framework:"SOC 2",status:"Partial",explanation:"Archived automated rationale.",
    evidenceVerification:{status:"verified"},decision:{status:"Pending"},excerpts:[ref],
    criterionAssessments:[{id:"c1",description:"Require prior approval.",status:"Partially Supported",evidence:[ref]}]};
  const second={...finding,id:"A2",title:"Access removal",status:"Not Assessed",evidenceVerification:{status:"failed"},excerpts:[],
    criterionAssessments:[{id:"c2",description:"Remove stale access.",status:"Unverified",evidence:[]}]};
  const record={id:"record-1",name:"Access policy",source:{text,hasOriginal:true,fileType:"pdf",sections:[{...ref,text,start:0,end:text.length}]},
    methodId:"gemini",results:[finding,second]};
  const calls=[];
  window.confirm=()=>false;
  window.PolicyWorkspace={canReview:()=>true,reviewIdentity:()=>"analyst@example.org",populateControl(){}};
  const location={hash:"#results/record-1"};
  const ctx=vm.createContext({window,document,report:record,selected:null,location,labels,
    history:{pushState(_a,_b,hash){location.hash=hash;},replaceState(_a,_b,hash){location.hash=hash;}},
    $:selector=>document.querySelector(selector),esc:value=>String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;"),
    label:value=>value==="Partial"?"Partially Present":value,options:items=>items.map(item=>'<option value="'+item+'">'+item+'</option>').join(""),
    structuredClone,PolicyReviewSummary:summary,classifyPolicyCriteria,loadHistory(){},render(){},
    api:async(url,request)=>{
      const input=JSON.parse(request.body);
      calls.push({url,input});
      const row={...input,id:"rev-"+calls.length,reviewerIdentifier:"analyst@example.org",timestamp:"2026-12-05T00:00:00Z"};
      return {...finding,analystReviewHistory:[row],analystDraft:row.status==="Draft"?row:null,analystReview:row.status==="Completed"?row:null};
    },
  });
  vm.runInContext(fs.readFileSync("public/analyst-review.js","utf8"),ctx);
  ctx.openAnalystReview(finding);
  return {ctx,document,record,calls,location,ref};
}

test("review opens a dedicated route, navigates between findings and keeps source controls available",()=>{
  const {ctx,document,location}=harness();
  assert.equal(location.hash,"#results/record-1/review");
  assert.equal(document.querySelectorAll(".analyst-panel").length,3);
  assert.equal(document.querySelector("mark").textContent,"Approval is required.");
  assert.match(document.querySelector("#analyst-source-context").textContent,/Additional context/);
  assert.match(document.querySelector("#analyst-original a").getAttribute("href"),/#page=2$/);
  document.querySelector("[data-criterion-source]").onclick();
  assert.equal(document.querySelector('[data-panel="source"]').getAttribute("aria-pressed"),"true");
  document.querySelector("#analyst-prev").onclick();
  assert.equal(ctx.selected.id,"A2");
  assert.match(document.querySelector(".analyst-alert").textContent,/Manual assessment is required/);
  assert.equal(document.querySelector("#analyst-suggestion").textContent,"Pending criterion assessment");
  document.querySelector("#analyst-return").onclick();
  assert.equal(location.hash,"#results/record-1");
  assert.equal(document.querySelector("#review-workspace").hidden,true);
});

test("criterion edits recompute the rubric, protect unsaved edits and save a consolidated draft and review",async()=>{
  const {ctx,document,calls}=harness();
  const decision=document.querySelector("[data-criterion-status]");
  decision.value="Supported";
  decision.onchange();
  assert.equal(document.querySelector("#analyst-suggestion").textContent,"Present");
  const reason=document.querySelector("[data-criterion-reason]");
  reason.oninput({target:{value:"Approval is explicit."}});
  document.querySelector("#analyst-prev").onclick();
  assert.equal(ctx.selected.id,"A1");
  await document.querySelector("#analyst-save-draft").onclick();
  assert.equal(calls[0].input.status,"Draft");
  assert.deepEqual(calls[0].input.criteria,[{id:"c1",status:"Supported",reason:"Approval is explicit.",evidence:[]}]);
  assert.equal(vm.runInContext("reviewDirty()",ctx),false);
  await document.querySelector("#analyst-save").onclick();
  assert.equal(calls[1].input.status,"Completed");
  assert.equal(calls[1].input.revision,"rev-1");
  assert.equal(ctx.selected.id,"A1");
});

test("source search and exact manual selections are preserved in the save payload",async()=>{
  const {ctx,document,calls,ref}=harness();
  document.querySelector("#analyst-source-search").value="additional context";
  document.querySelector("#analyst-find-source").onclick();
  assert.equal(document.querySelector("mark").textContent,"Additional context");
  assert.equal(document.querySelector("#analyst-passage"),null);
  const viewer=document.querySelector(".analyst-source-text");
  const node=viewer.firstChild;
  const browserRange={startContainer:node,startOffset:ref.start,toString:()=>ref.text};
  document.createRange=()=>({selectNodeContents(){},setEnd(){},toString:()=>viewer.textContent.slice(0,ref.start)});
  ctx.window.getSelection=()=>({rangeCount:1,isCollapsed:false,anchorNode:node,focusNode:node,getRangeAt:()=>browserRange});
  ctx.captureAnalystSelection();
  assert.equal(document.querySelector("#analyst-attach-action").hidden,false);
  document.querySelector("#analyst-attach").onclick();
  await document.querySelector("#analyst-save-draft").onclick();
  assert.deepEqual(calls[0].input.criteria[0].evidence,[{sectionId:ref.sectionId,start:ref.start,end:ref.end}]);
  assert.equal(calls[0].input.criteria[0].status,null);
});

test("verified suggestions populate the final control but require explicit confirmation",async()=>{
  const {document,calls}=harness();
  assert.equal(document.querySelector("#analyst-final").value,"Partial");
  assert.match(document.querySelector("[data-criterion-state]").textContent,/Awaiting confirmation/);
  await document.querySelector("#analyst-save").onclick();
  assert.equal(calls.length,0);
  document.querySelector("#analyst-accept-verified").onclick();
  assert.equal(document.querySelector("[data-criterion-status]").value,"Partially Supported");
  const final=document.querySelector("#analyst-final");
  final.value="Present";
  final.onchange({target:final});
  assert.equal(document.querySelector("#analyst-override-field").hidden,false);
  await document.querySelector("#analyst-save").onclick();
  assert.equal(calls.length,0);
  document.querySelector("#analyst-use-suggestion").onclick();
  assert.equal(final.value,"Partial");
  assert.equal(document.querySelector("#analyst-override-field").hidden,true);
  await document.querySelector("#analyst-save").onclick();
  assert.equal(calls[0].input.finalClassification,null);
});

test("dashboard and report summaries count failed verification once and keep finalized classifications separate",()=>{
  const {record}=harness();
  record.results[1].analystReview={status:"Completed",finalClassification:"Absent",overridden:true};
  record.results.push({...record.results[0],id:"out",applicability:{status:"Out of Scope"}});
  const result=summary.assessmentSummary(record);
  assert.equal(result.applicable,2);
  assert.equal(result.excluded,1);
  assert.equal(result.reviewed,1);
  assert.deepEqual(result.automated.filter(([,value])=>value),[["Partial",1],["Evidence Verification Failed",1]]);
  assert.deepEqual(result.progress.filter(([,value])=>value),[["Pending",1],["Overridden",1]]);
  assert.deepEqual(result.final.filter(([,value])=>value),[["Absent",1]]);
});
