const labels=['Present','Partial','Absent','Insufficient Evidence','Not Assessed'];
const topics=[['Access management',['access','authorized','privilege','review']],['Incident response',['incident','report','response','escalation']],['Data protection',['data','encryption','confidential','protect']],['Business continuity',['backup','restore','recovery','test']],['Security awareness',['training','awareness','employee','annual']],['Risk assessment',['risk','assessment','mitigation','review']],['Monitoring and logging',['log','monitor','alert','review']],['Supplier security',['supplier','vendor','security','assessment']]];
function analyze(text,framework,category,sourceId){
 const sections=[...text.matchAll(/[^.!?\n]+(?:[.!?]|$)/g)].map(m=>({text:m[0],start:m.index,end:m.index+m[0].length}));
 return framework.flatMap(f=>topics.map(([title,terms],i)=>{
 const excerpts=sections.map(s=>({...s,matched:terms.filter(t=>new RegExp('\\b'+t+'\\w*\\b','i').test(s.text))})).filter(s=>s.matched.length).sort((a,b)=>b.matched.length-a.matched.length).map(s=>({...s,sourceId,page:null,section:null}));
 const best=excerpts[0];const matched=best?.matched||[];const excluded=(category==='Access Control Policy'&&i!==0)||(category==='Incident Response Policy'&&i!==1)||(category==='Acceptable Use Policy'&&![0,2,4].includes(i));
 const status=excluded?'Not Assessed':matched.length>=3?'Present':matched.length?'Partial':'Insufficient Evidence';
 return {id:f+'-'+(i+1),framework:f,title,description:'Illustrative research topic: '+title.toLowerCase()+'. Not official framework requirement text.',status,matched,terms,excerpts:excluded?[]:excerpts,explanation:excluded?'Excluded by the prototype category scope mapping.':`${matched.length} of ${terms.length} keyword groups occur in the strongest passage. This heuristic does not determine whether an obligation is satisfied.`,gaps:excluded?[]:terms.filter(t=>!matched.includes(t)),decision:{status:'Pending',finalClassification:null,notes:'',explanation:'',followUp:false,timestamp:null}};
 }));
}
function review(finding,input) {
  if (input.reviewStatus === undefined) return legacyReview(finding, input);
  const {reviewStatus, finalClassification, reviewerIdentifier} = input;
  if (!['Pending','Approved','Rejected','Needs Clarification'].includes(reviewStatus))
    throw Error('Select a valid review status.');
  if (typeof reviewerIdentifier !== 'string' || !reviewerIdentifier.trim() || reviewerIdentifier.length > 200)
    throw Error('Enter a reviewer identifier.');
  const approved = reviewStatus === 'Approved';
  const evidenceAudit = input.evidenceAudit ?? null;
  if (evidenceAudit !== null) {
    const {citations,correct,claims,unsupported} = evidenceAudit;
    const counts = [citations,correct,claims,unsupported];
    if (counts.some(n=>!Number.isInteger(n) || n<0 || n>10000) || correct>citations || unsupported>claims)
      throw Error('Enter valid evidence audit counts.');
  }
  if (approved && !labels.slice(0, -1).includes(finalClassification))
    throw Error('Select a valid analyst classification.');
  const changed = approved && finalClassification !== finding.status;
  if (changed && !input.explanation?.trim()) throw Error('An override requires an explanation.');
  if (approved && !changed && finding.evidenceVerification?.status === 'failed')
    throw Error('Evidence verification failed. Select an independent classification or request clarification.');
  return {...finding, decision:{
    status: reviewStatus,
    finalClassification: approved ? finalClassification : null,
    reviewerIdentifier: reviewerIdentifier.trim(),
    evidenceAudit,
    notes: input.notes ?? finding.decision.notes,
    explanation: changed ? input.explanation.trim() : '',
    followUp: input.followUp ?? finding.decision.followUp,
    timestamp: new Date().toISOString(),
  }};
}
function legacyReview(finding,input){if(finding.evidenceVerification?.status==='failed'&&input.action==='confirm')throw Error('Evidence verification failed; use an explicit analyst override or mark uncertain.');if(!labels.includes(input.finalClassification)&&input.action!=='notes')throw Error('Select a valid classification.');if(input.action==='override'&&(input.finalClassification===finding.status||!input.explanation?.trim()))throw Error('An override needs a different classification and an explanation.');if(!['confirm','override','notes','uncertain'].includes(input.action))throw Error('Invalid review action.');return {...finding,decision:{...finding.decision,status:input.action==='uncertain'?'Uncertain':input.action==='notes'?finding.decision.status:input.action==='confirm'?'Confirmed':'Overridden',finalClassification:input.action==='uncertain'?null:input.action==='notes'?finding.decision.finalClassification:input.action==='confirm'?finding.status:input.finalClassification,notes:input.notes===undefined?finding.decision.notes:String(input.notes).slice(0,10000),explanation:input.explanation===undefined?finding.decision.explanation:String(input.explanation).slice(0,10000),followUp:input.followUp===undefined?finding.decision.followUp:input.followUp,timestamp:new Date().toISOString()}};}
const {requirements,version}=require('./requirements');
const {structure}=require('./extraction');
function assess(source,frameworks,category,method='keyword'){
 if(method!=='keyword')throw Error('Requested method '+method+' is unavailable. No semantic or transformer model is installed.');
 return requirements.filter(r=>frameworks.includes(r.framework)).map(r=>{
 const eligible=r.applicableCategories.includes(category);
 const excerpts=eligible?source.sections.map(s=>({...s,matched:r.terms.filter(t=>new RegExp('\\b'+t+'\\w*\\b','i').test(s.text))})).filter(s=>s.matched.length).sort((a,b)=>b.matched.length-a.matched.length):[];
 for(const e of excerpts)if(source.text.slice(e.start,e.end)!==e.text)throw Error('Evidence source mismatch.');
 const matched=excerpts[0]?.matched||[];const gaps=r.terms.filter(t=>!matched.includes(t));
 return {...r,status:!eligible?'Not Assessed':matched.length>=3?'Present':matched.length?'Partial':'Insufficient Evidence',excerpts,matched,gaps,matchedCriteria:r.criteria.filter(c=>matched.includes(c.id)),unresolvedCriteria:r.criteria.filter(c=>!matched.includes(c.id)),evaluationMethod:'keyword-v0.2',explanation:!eligible?'Outside research checklist category scope.':matched.length+' of '+r.terms.length+' lexical criteria found in strongest section. Keyword coverage does not establish substantive satisfaction; negation and paraphrases are not resolved.',decision:{status:'Pending',finalClassification:null,notes:'',explanation:'',followUp:false,timestamp:null}};
 });
}
module.exports={analyze,assess,review,labels};

