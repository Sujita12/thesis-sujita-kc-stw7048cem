(function(root){
const labels=['Present','Partial','Absent','Not Assessed','Insufficient Evidence'];
function evaluate(report, annotations, dataset){
 if(!dataset || !Array.isArray(annotations) || !annotations.length) throw Error('Provide a dataset name and expert labels.');
 const scopeComparisons=[],verificationFailures=[];
 const seen=new Set(), matrix=labels.map(()=>labels.map(()=>0)), comparisons=[];
 for(const a of annotations){
  const f=report.results.find(f=>f.id===a.id);
  if(!f || seen.has(a.id) || (!labels.includes(a.classification) && !a.applicability)) throw Error('Labels must have unique known finding IDs and valid classifications.');
  seen.add(a.id);
  if(a.applicability){if(!['In Scope','Out of Scope','Requires Scope Review'].includes(a.applicability))throw Error('Invalid applicability label.');scopeComparisons.push({id:f.id,predicted:f.applicability?.status??'Legacy scope unknown',expert:a.applicability,correct:f.applicability?.status===a.applicability});}
  if(f.evidenceVerification?.status==='failed'){verificationFailures.push({id:f.id,expert:a.classification,verification:f.evidenceVerification});continue;}
  if(!labels.includes(a.classification))continue;
  if(f.applicability && (f.applicability.status!=='In Scope' || (a.applicability && a.applicability!=='In Scope')))continue;
  matrix[labels.indexOf(a.classification)][labels.indexOf(f.status)]++;
  comparisons.push({id:f.id,predicted:f.status,expert:a.classification,correct:f.status===a.classification});
 }
 const metrics=labels.map((label,i)=>{const tp=matrix[i][i],fp=matrix.reduce((n,r)=>n+r[i],0)-tp,fn=matrix[i].reduce((n,v)=>n+v,0)-tp;const precision=tp+fp?tp/(tp+fp):null,recall=tp+fn?tp/(tp+fn):null;return {label,tp,fp,fn,precision,recall,f1:2*tp+fp+fn?2*tp/(2*tp+fp+fn):null};});
 return {verificationFailures,scopeComparisons,policyDetection:report.policyDetection,selectedPolicyType:report.selectedPolicyType,assessmentMode:report.assessmentMode,applicabilityVersion:report.applicabilityVersion,dataset,assessmentId:report.id,method:report.method,modelVersion:report.modelVersion,datasetVersion:report.datasetVersion,createdAt:new Date().toISOString(),labels,matrix,metrics,comparisons,annotations};
}
if(typeof module!=='undefined')module.exports={evaluate};else root.PolicyEvaluation={evaluate};
})(globalThis);
