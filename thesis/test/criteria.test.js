const {test} = require("node:test");
const assert = require("node:assert/strict");
const {prepare,validateOutput} = require("../lib/ai-assessment");
const {structure} = require("../lib/extraction");
const {classify,sourceEvidence} = require("../lib/criteria");

const recorded = "Managers record approval decisions in the access register.";
const mandate = "Managers must approve requests before user access is granted.";
const exception = "The user access process does not require any prior approval.";
const category = "Other";
const requirement = {
  id:"access",title:"User approval",description:"Record access approvals and require prior approval.",
  framework:"SOC 2",applicableCategories:[category],
  criteria:[{id:"record",description:"Record user access approvals."},
    {id:"prior",description:"Require approval before granting user access."}],
};
const source = structure([recorded,mandate,exception].map((text,i)=>({page:i+1,text})),"test");
const plan = prepare(source,["SOC 2"],category,[requirement]);
const decision = (id,status,evidence=[],gapType) => ({id,status,evidence,...(gapType?{gapType}:{})});
const evidence = (i,relationship) => ({sectionId:source.sections[i].sectionId,quote:source.sections[i].text,relationship});
const record = decision("record","Supported",[evidence(0,"Supports")]);
const prior = decision("prior","Unverified",[],"Obligation");
const assess = (criteria,fields={}) => validateOutput({findings:[{id:"access",classification:"Present",criteria,...fields}]},
  source,plan,{category})[0];

test("documented approval and mandatory prior approval are assessed independently",()=>{
  const finding = assess([record,prior]);
  assert.equal(finding.status,"Partial");
  assert.equal(finding.modelClassificationMismatch,true);
  assert.match(finding.explanation,/1 unverified/);
  assert.match(finding.criterionAssessments[1].question,/explicit obligation.*before granting user access/);
  assert.equal(sourceEvidence("record",finding.excerpts)[0].page,1);
  assert.deepEqual(sourceEvidence("prior",finding.excerpts),[]);
  const complete = assess([record,decision("prior","Supported",[evidence(1,"Supports")])]);
  assert.equal(complete.status,"Present");
});
test("missing, fabricated and contradictory rationale references fail validation",()=>{
  assert.throws(()=>assess([record,decision("prior","Supported")]),/disagrees/);
  assert.throws(()=>assess([record,decision("prior","Unverified",[evidence(1,"Supports")])]),/disagrees/);
  assert.throws(()=>assess([record,prior],{explanation:"Approval is required before access."}),/structured criterion evidence/);
  assert.throws(()=>assess([record,decision("prior","Supported",[{...evidence(1,"Supports"),quote:"Invented prior approval."}])]),/does not exist/);
  assert.throws(()=>assess([record,decision("prior","Supported",[{...evidence(1,"Supports"),sectionId:"unknown"}])]),/evidence reference/);
  assert.throws(()=>assess([record,record]),/criterion decision/);
  assert.throws(()=>assess([record,decision("prior","Contradicted",[evidence(1,"Supports"),evidence(1,"Contradicts")])]),/inconsistent roles/);
});
test("partial implementation yields Partial and a targeted clarification question",()=>{
  const finding = assess([decision("record","Unverified"),decision("prior","Partially Supported",[evidence(0,"Partially Supports")],"Timing")]);
  assert.equal(finding.status,"Partial");
  assert.equal(finding.criterionAssessments[1].status,"Partially Supported");
  assert.match(finding.criterionAssessments[1].gap,/timing/);
  assert.equal(sourceEvidence("prior",finding.excerpts)[0].relationship,"Partially Supports");
});
test("conflicting source evidence is preserved and cannot establish absence or presence",()=>{
  const conflict = decision("prior","Contradicted",[evidence(1,"Supports"),evidence(2,"Contradicts")]);
  const finding = assess([decision("record","Unverified"),conflict]);
  assert.equal(finding.requiresCriterionReview,true);
  assert.equal(finding.criterionAssessments[1].conflict,true);
  assert.equal(finding.status,"Insufficient Evidence");
  assert.deepEqual(sourceEvidence("prior",finding.excerpts).map(quote=>quote.page),[2,3]);
  assert.equal(assess([record,conflict]).status,"Partial");
  assert.equal(classify([{status:"Contradicted"},{status:"Contradicted"}]),"Absent");
  assert.equal(classify([{status:"Contradicted"},{status:"Unverified"}]),"Insufficient Evidence");
});
