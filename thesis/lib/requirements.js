const version='research-checklist-1.0';
const definitions=[
 ['Access governance','Access Control Policy',['access','authorized','privilege','review'],'Document how access is authorized, privileged access is handled, and permissions are reviewed.'],
 ['Incident handling','Incident Response Policy',['incident','report','response','escalation'],'Describe incident reporting, response responsibilities, and escalation routes.'],
 ['Sensitive information handling','Acceptable Use Policy',['data','encryption','confidential','protect'],'Describe safeguards for confidential information and its handling.'],
 ['Recovery planning','Other',['backup','restore','recovery','test'],'Describe backup arrangements, restoration, and recovery testing.'],
 ['Personnel awareness','Acceptable Use Policy',['training','awareness','employee','annual'],'Describe employee security awareness and training arrangements.'],
 ['Risk review','Other',['risk','assessment','mitigation','review'],'Describe security risk identification, assessment, treatment, and review.'],
 ['Event observation','Other',['log','monitor','alert','review'],'Describe security event logging, monitoring, and follow-up.'],
 ['Third-party safeguards','Other',['supplier','vendor','security','assessment'],'Describe security expectations and assessment of suppliers.' ]
];
const sources={'ISO 27001':{frameworkVersion:'2022 Annex A research scope',url:'https://www.iso.org/standard/27001'},'SOC 2':{frameworkVersion:'2017 TSC, revised points of focus 2022 research scope',url:'https://www.aicpa-cima.com/resources/download/2017-trust-services-criteria-with-revised-points-of-focus-2022'}};
const requirements=Object.entries(sources).flatMap(([framework,source])=>definitions.map(([title,category,terms,description],i)=>({id:`RCL-${framework==='SOC 2'?'SOC':'ISO'}-${String(i+1).padStart(3,'0')}`,framework,frameworkVersion:source.frameworkVersion,title,description,terms,applicableCategories:['Information Security Policy','Other',category],criteria:terms.map(term=>({id:term,description:'Research lexical signal: '+term,terms:[term]})),source:{...source,wording:'Original PolicyLens research summary; not official wording, an authoritative mapping, or a complete framework checklist.',datasetVersion:version}})));
module.exports={requirements,version};
