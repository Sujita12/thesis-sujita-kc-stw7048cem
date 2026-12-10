const {createHash}=require('node:crypto');
const labels=['Present','Partial','Absent','Insufficient Evidence'];
const approved = status => ['Confirmed','Overridden','Approved'].includes(status);
const rate = (numerator, denominator) => denominator ? numerator / denominator : null;
function metrics(rows,key){const matrix=labels.map(()=>labels.map(()=>0));const excluded={unreviewed:0,unresolved:0,outOfScope:0,verificationFailed:0};let scored=0;
 for(const r of rows){if(r.applicability?.status && r.applicability.status!=='In Scope'){excluded.outOfScope++;continue;}if(!approved(r.review.status)){excluded[['Uncertain','Rejected','Needs Clarification'].includes(r.review.status)?'unresolved':'unreviewed']++;continue;}if(r.review.followUp){excluded.unresolved++;continue;}if(!labels.includes(r.expert)){excluded.unresolved++;continue;}if(r[key+'Verification']==='failed'){excluded.verificationFailed++;continue;}if(!labels.includes(r[key])){excluded.unresolved++;continue;}matrix[labels.indexOf(r.expert)][labels.indexOf(r[key])]++;scored++;}
 const classes=labels.map((label,i)=>{const tp=matrix[i][i],support=matrix[i].reduce((a,b)=>a+b,0),predicted=matrix.reduce((a,r)=>a+r[i],0),fp=predicted-tp,fn=support-tp;return {label,support,tp,fp,fn,falsePositiveRate:rate(fp,scored-support),falseNegativeRate:rate(fn,support),precision:!scored?null:predicted?tp/predicted:0,recall:!scored?null:support?tp/support:0,f1:!scored?null:2*tp+fp+fn?2*tp/(2*tp+fp+fn):0};});
 const average=weighted=>Object.fromEntries(['precision','recall','f1'].map(k=>[k,scored?classes.reduce((n,c)=>n+c[k]*(weighted?c.support:1),0)/(weighted?scored:classes.length):null]));const quality = evidenceMetrics(rows,key);
 return {labels,matrix,classes,accuracy:rate(classes.reduce((n,c)=>n+c.tp,0),scored),falsePositiveRate:classes[0].falsePositiveRate,falseNegativeRate:classes[0].falseNegativeRate,...quality,reviewedEvidence:key==='ai'?reviewedEvidenceMetrics(rows):null,macro:average(false),weighted:average(true),scored,excluded,total:rows.length,convention:'All four coverage classes included in macro; undefined per-class denominators use zero; aggregates are null when no cases are scored.'};}
function reviewedEvidenceMetrics(rows) {
  const totals = {cases:0,citations:0,correct:0,claims:0,unsupported:0};
  for (const row of rows) {
    const audit = row.reviewedEvidence;
    if (!audit || (row.applicability?.status && row.applicability.status !== 'In Scope')) continue;
    totals.cases++;
    for (const key of ['citations','correct','claims','unsupported']) totals[key] += audit[key];
  }
  return {...totals,citationCorrectness:rate(totals.correct,totals.citations),unsupportedClaimRate:rate(totals.unsupported,totals.claims)};
}
function evidenceMetrics(rows,key) {
  const totals = {citations:0,located:0,claims:0,unsupported:0};
  for (const row of rows) {
    const audit = row[key+'EvidenceAudit'];
    if (!audit) continue;
    for (const field of Object.keys(totals)) totals[field] += audit[field];
  }
  return {...totals,citationCorrectness:rate(totals.located,totals.citations),unsupportedClaimRate:rate(totals.unsupported,totals.claims)};
}
function auditEvidence(finding, source) {
  const result = {citations:0,located:0,claims:0,unsupported:0};
  if (finding.status === 'Not Assessed' && finding.evidenceVerification?.status !== 'failed') return result;
  const cited = new Set(), claims = new Set();
  const record = (quote, valid) => {
    result.citations++;
    if (valid) result.located++;
    for (const id of quote.criterionIds || []) {
      claims.add('support:'+id);
      if (valid) cited.add('support:'+id);
    }
    for (const id of quote.partialCriterionIds || []) {
      claims.add('partial:'+id);
      if (valid) cited.add('partial:'+id);
    }
    for (const id of quote.refutedCriterionIds || []) {
      claims.add('refute:'+id);
      if (valid) cited.add('refute:'+id);
    }
  };
  if (finding.evidenceVerification?.status === 'failed') {
    const attempts = finding.evidenceVerification.failures || [];
    const prediction = attempts.at(-1)?.predictions?.[0];
    if (Array.isArray(prediction?.criteria)) for (const criterion of prediction.criteria) {
      if (typeof criterion?.id !== 'string') continue;
      const id = criterion.id;
      const claim = {"Supported":"support:","Partially Supported":"partial:","Contradicted":"refute:"}[criterion.status];
      if (typeof claim === 'string') claims.add(claim+id);
      if (!Array.isArray(criterion.evidence)) continue;
      for (const quote of criterion.evidence) {
        if (!quote || typeof quote !== 'object') continue;
        const section = source.sections.find(s=>s.sectionId===quote.sectionId);
        const valid = !!section && typeof quote.quote==='string' && !!quote.quote.trim() && section.text.includes(quote.quote);
        record({
          criterionIds:quote.relationship==='Supports'?[id]:[],
          partialCriterionIds:quote.relationship==='Partially Supports'?[id]:[],
          refutedCriterionIds:quote.relationship==='Contradicts'?[id]:[],
        },valid);
      }
    }
    if (Array.isArray(prediction?.supportedCriterionIds))
      for (const id of prediction.supportedCriterionIds) claims.add('support:'+id);
    if (Array.isArray(prediction?.evidence)) for (const quote of prediction.evidence) {
      if (!quote || typeof quote !== 'object') continue;
      const section = source.sections.find(s=>s.sectionId===quote.sectionId);
      const valid = !!section && (quote.quote === undefined || (typeof quote.quote==='string' && !!quote.quote.trim() && section.text.includes(quote.quote)));
      record({...quote,criterionIds:Array.isArray(quote.criterionIds)?quote.criterionIds:[],refutedCriterionIds:Array.isArray(quote.refutedCriterionIds)?quote.refutedCriterionIds:[]},valid);
    }
  } else {
    for (const criterion of finding.matchedCriteria || []) claims.add('support:'+criterion.id);
    for (const criterion of finding.refutedCriteria || []) claims.add('refute:'+criterion.id);
    for (const section of finding.excerpts || []) {
      const original = source.sections.find(s=>s.sectionId===section.sectionId && s.page===section.page && s.start===section.start && s.end===section.end && s.text===section.text);
      for (const quote of section.aiQuotes || []) {
        const valid = !!original && quote.start>=original.start && quote.end<=original.end && quote.end>quote.start && source.text.slice(quote.start,quote.end)===quote.text;
        record(quote,valid);
      }
    }
  }
  result.claims = claims.size;
  result.unsupported = [...claims].filter(claim=>!cited.has(claim)).length;
  return result;
}
function compare(ai,keyword,dataset){if(ai.source.id!==keyword.source.id||ai.datasetVersion!==keyword.datasetVersion||ai.category!==keyword.category||ai.assessmentMode!==keyword.assessmentMode||ai.results.length!==keyword.results.length)throw Error('Runs must use the same document and checklist version.');const rows=ai.results.map(f=>{const k=keyword.results.find(x=>x.id===f.id);if(!k)throw Error('Checklist requirements differ.');const expert=approved(f.decision.status)?f.decision.finalClassification:null;return {id:f.id,title:f.title,framework:f.framework,applicability:f.applicability,ai:f.status,originalAiPrediction:f.originalModelPrediction??f.status,keyword:k.status,expert,review:f.decision,aiVerification:f.evidenceVerification?.status,aiEvidenceAudit:auditEvidence(f,ai.source),reviewedEvidence:f.decision.evidenceAudit??null,keywordVerification:k.evidenceVerification?.status,agreement:expert?{ai:f.status===expert,keyword:k.status===expert}:null,evidence:{ai:f.excerpts,keyword:k.excerpts}};});for(const r of rows){const eligible=(!r.applicability||r.applicability.status==='In Scope')&&approved(r.review.status)&&!r.review.followUp&&labels.includes(r.expert);r.agreement=eligible?{ai:r.aiVerification==='failed'||!labels.includes(r.ai)?null:r.ai===r.expert,keyword:r.keywordVerification==='failed'||!labels.includes(r.keyword)?null:r.keyword===r.expert}:null;}return {metricsVersion:"validation-metrics-2.1",dataset,createdAt:new Date().toISOString(),aiAssessmentId:ai.id,keywordAssessmentId:keyword.id,documentId:ai.source.id,policyName:ai.name,checklistVersion:ai.datasetVersion,checklistHash:createHash('sha256').update(JSON.stringify(ai.results.map(f=>({id:f.id,criteria:f.criteria,applicability:f.applicability})))).digest('hex'),scope:{category:ai.category,mode:ai.assessmentMode,version:ai.applicabilityVersion,decisions:ai.applicabilityDecisions},runs:{ai:{model:ai.modelVersion,prompt:ai.analysisMetadata,method:ai.method},keyword:{model:keyword.modelVersion,method:keyword.method,parameters:keyword.parameters}},rows,metrics:{ai:metrics(rows,'ai'),keyword:metrics(rows,'keyword')}};}
module.exports={compare,metrics,auditEvidence,evidenceMetrics,reviewedEvidenceMetrics,labels};
