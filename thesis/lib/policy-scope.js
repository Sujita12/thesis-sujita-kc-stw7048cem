const {requirements}=require('./requirements');
const version='policy-scope-1.1';
const categories=['Access Control Policy','Information Security Policy','Incident Response Policy','Business Continuity Policy','Disaster Recovery Policy','Acceptable Use Policy','Data Protection Policy','Vendor Risk Management Policy','Other'];
const signals=[/access control|identity and access|access management/i,/information security policy|security governance/i,/incident response|incident management/i,/business continuity/i,/disaster recovery/i,/acceptable use/i,/data protection|data privacy/i,/vendor risk|supplier security|third.party risk/i];
function detect(text,name=''){
 const title=name+' '+text.split(/\r?\n/).slice(0,12).join(' '), intro=text.slice(0,4000);
 const scores=signals.map((re,i)=>({category:categories[i],score:(re.test(title)?6:0)+(re.test(intro)?3:0)+(re.test(text)?1:0)})).sort((a,b)=>b.score-a.score);
 const best=scores[0], ambiguous=!best.score || best.score===scores[1].score;
 return {category:ambiguous?'Other':best.category,requiresReview:ambiguous,method:'title-heading-scope-signals-v1',reason:ambiguous?'No unique policy-type signal; analyst scope review required.':'Policy-type phrase found in document title, opening text, or content.',scores};
}
const access=[
 ['User access provisioning',['provision','account','request','access'],'Require an identified owner and approved provisioning process before user access is enabled.'],
 ['Authorization and approval',['approval','manager','authorized','access'],'Require documented authorization by an accountable approver before granting access.'],
 ['Least privilege',['least privilege','minimum','permission','role'],'Require role-based minimum permissions and restrict unnecessary access.'],
 ['Privileged access management',['administrator','privileged','individual','shared'],'Require individually attributable administrator identities; prohibit routine shared administrator accounts or define tightly controlled exceptions with accountability.'],
 ['Identity and authentication',['identity','authentication','unique','password'],'Require unique identities and defined authentication safeguards.'],
 ['Multi-factor authentication',['multi-factor','mfa','required','remote'],'Mandate MFA for privileged and remote access; optional or merely recommended MFA is insufficient.'],
 ['Access reviews',['review','access','periodic','owner'],'Require recurring access reviews with accountable owners and correction of unnecessary permissions.'],
 ['User access revocation',['revoke','termination','immediately','disable'],'Require prompt revocation on termination and role changes with a concrete enforceable deadline; undefined or multi-day delays need gap review.'],
 ['Segregation of duties',['segregation','conflict','duties','approval'],'Separate conflicting duties or document compensating controls and independent approval.'],
 ['Service account management',['service account','owner','credential','review'],'Require service account ownership, restricted permissions, credential lifecycle safeguards and periodic review.'],
 ['Access logging and monitoring',['access','log','monitor','review'],'Log authentication and privileged access activity and define monitoring and review responsibilities.'],
 ['Third-party access management',['third-party','access','expiry','approval'],'Require approved, time-limited third-party access and revocation when access is no longer needed.']
];
const additionalAccessCriteria = {
  0: ["Define how user access requests are submitted."],
  3: ["Require reviews of privileged assignments."],
  9: ["Require deactivation of service accounts when no longer needed."],
};
const mappings={
 'Information Security Policy':[0,1,2,3,4,5,6,7],
 'Incident Response Policy':[1,6], 'Business Continuity Policy':[3], 'Disaster Recovery Policy':[3],
 'Acceptable Use Policy':[0,2,4], 'Data Protection Policy':[0,2], 'Vendor Risk Management Policy':[7,5]
};
function plan(source,frameworks,category,mode='policy-specific'){
 if(!['policy-specific','full-framework'].includes(mode))throw Error('Invalid assessment mode.');
 const selected=requirements.filter(r=>frameworks.includes(r.framework)).map(r=>({...r}));
 for(const framework of frameworks)access.forEach(([title,terms,description],i)=>selected.push({id:'PSA-'+(framework==='SOC 2'?'SOC':'ISO')+'-'+String(i+1).padStart(3,'0'),framework,frameworkVersion:framework==='SOC 2'?'2017 TSC research scope':'2022 research scope',title,description,terms,criteria:[["Define a user access provisioning process.","Identify an accountable access owner.","Require approval before enabling access.","Document access assignments."],["Identify who can approve access.","Require authorization before granting access.","Record authorization decisions.","Require additional approval for privileged access."],["Require minimum permissions necessary for job duties.","Define roles or permission boundaries.","Restrict unnecessary elevated access.","Require correction of excessive permissions."],["Require privileged access safeguards.","Require individually attributable administrator identities.","Prohibit routine shared administrator accounts or define tightly controlled accountable exceptions.","Limit privileged assignments."],["Require unique user identities.","Define authentication requirements.","Protect authentication credentials.","Define password or equivalent authenticator safeguards."],["Mandate MFA for privileged access.","Mandate MFA for remote access.","Use mandatory language rather than optional recommendations.","Define enforcement or tightly controlled MFA exceptions."],["Require recurring access reviews.","Assign a review owner.","Define review frequency.","Require correction or removal of inappropriate permissions."],["Require access revocation on termination.","Require access changes when roles change.","Define a concrete prompt revocation deadline; undefined or multi-day delays do not support this criterion.","Identify responsibility for timely disabling access."],["Identify conflicting duties.","Separate conflicting access permissions.","Require independent approval for exceptions.","Define compensating controls when separation is impractical."],["Assign service account ownership.","Restrict service account permissions.","Define service account credential rotation or lifecycle protection.","Require periodic review of service accounts."],["Require logging of authentication activity.","Require logging of privileged access activity.","Define monitoring responsibilities.","Require access log review or investigation."],["Require approval of third-party access.","Limit third-party access to necessary scope.","Define access expiry or review.","Revoke third-party access when no longer needed."]][i].concat(additionalAccessCriteria[i] || []).map((description,j)=>({id:'criterion-'+(j+1),description})),source:{datasetVersion:version,wording:'Original PolicyLens research criterion; no verified official control mapping.'}}));
 return selected.map(r=>{
  const accessItem=r.id.startsWith('PSA-'),index=Number(r.id.slice(-3))-1;
  let status='Out of Scope',reason='No documented relationship in the versioned policy-category mapping.';
  if(mode==='full-framework'){status='In Scope';reason='Full framework document-coverage mode explicitly includes the broader research checklist.';}
  else if(category==='Other'){status='Requires Scope Review';reason='Policy type is ambiguous or unsupported; an analyst must select the scope.';}
  else if(category==='Access Control Policy' && !accessItem && index===0){reason='Superseded by the twelve granular access lifecycle requirements; the general summary is not counted twice.';}
  else if(category==='Access Control Policy' && accessItem){status='In Scope';reason='Access lifecycle and safeguards directly relate to the selected access policy scope.';}
  else if(category!=='Access Control Policy' && !accessItem && mappings[category]?.includes(index)){status='In Scope';reason='Mapped to '+category+' by '+version+'.';}
  const semantic=require('./ai-rubric').rubric.find(x=>x.id===r.id);
  return {...r,criteria:semantic?.criteria || r.criteria,applicability:{status,reason,mappingVersion:version},applicableCategories:status==='In Scope'?[category]:[]};
 });
}
module.exports={version,categories,detect,plan};
