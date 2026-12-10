const { createHash } = require("node:crypto");
const { structure } = require("./extraction");
const { prepare, validateOutput, promptVersion } = require("./ai-assessment");
const { auditEvidence, metrics } = require("./validation");

const processes = [
  "employee access", "vendor access", "service account access", "emergency access",
  "remote access", "production changes", "database changes", "firewall changes",
  "backup restores", "key rotations", "certificate renewals", "incident closures",
  "risk exceptions", "supplier onboarding", "data exports", "account closures",
  "privilege grants", "device enrollment", "temporary accounts", "repository access",
  "software releases", "data retention exceptions", "physical access",
  "identity recovery", "system configuration changes",
];
function runDevelopmentBenchmark() {
  const rows = processes.flatMap((process, index) => {
    const approval = "Managers record approval before " + process + " begins.";
    const review = "Audit staff review the completion records for " + process + ".";
    const absence = "Managers do not record approvals for " + process +
      ", and audit staff do not review completion records for this process.";
    const scenarios = [
      {expected:"Present", text:approval+"\n\n"+review, supported:["approval","review"], refuted:[]},
      {expected:"Partial", text:approval, supported:["approval"], refuted:[]},
      {expected:"Absent", text:absence, supported:[], refuted:["approval","review"]},
      {expected:"Insufficient Evidence", text:"The organization aims to improve governance for "+process+".", supported:[], refuted:[]},
    ];
    return scenarios.map((item, variant) => {
      const id = "DEV-"+String(index*4+variant+1).padStart(3,"0");
      const title = "Approval and post-completion review for " + process;
      const criteria = [{id:"approval",description:approval},{id:"review",description:review}];
      const category = "Other";
      const source = structure([{page:1,text:item.text}],id);
      const requirement = {id,title,description:title,criteria,framework:"SOC 2",applicableCategories:[category]};
      const plan = prepare(source,["SOC 2"],category,[requirement]);
      const initial = {
        id, classification:variant===3?"Absent":item.expected,
        criteria:criteria.map((criterion,i)=>{
          const supported=item.supported.includes(criterion.id);
          const refuted=item.refuted.includes(criterion.id);
          const section=source.sections[refuted?0:i];
          return {id:criterion.id,status:refuted?"Contradicted":supported?"Supported":"Unverified",
            evidence:supported||refuted?[{sectionId:section.sectionId,quote:section.text,relationship:refuted?"Contradicts":"Supports"}]:[]};
        }),
      };
      const [finding] = validateOutput({findings:[initial]},source,plan,{category});
      return {id,title,source:item.text,criteria,expected:item.expected,ai:finding.status,
        scriptedPrediction:initial.classification,aiEvidenceAudit:auditEvidence(finding,source),evidence:finding.excerpts};
    });
  });
  const scoringRows = rows.map(row=>({...row,expert:row.expected,review:{status:"Approved"}}));
  return {datasetVersion:"policy-fixtures-1.0",engineVersion:promptVersion,metricsVersion:"validation-metrics-2.1",
    fixtureHash:createHash("sha256").update(JSON.stringify(rows.map(({id,source,criteria,expected})=>({id,source,criteria,expected})))).digest("hex"),
    labelSource:"Designed development fixtures with scripted responses. No expert labels or live model calls.",
    rows,metrics:metrics(scoringRows,"ai")};
}
module.exports = {runDevelopmentBenchmark};
