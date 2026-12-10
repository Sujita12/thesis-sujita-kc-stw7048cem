const {structure}=require('../lib/extraction');const {analyzeAI}=require('../lib/ai-assessment');const gemini=require('../lib/gemini');
(async()=>{const start=Date.now();try{
const source=structure([{page:null,text:'Only approved personnel may access company systems. Managers must approve access before it is granted. Privileged accounts require separate approval. Managers review all permissions quarterly and revoke access on termination.'}],'synthetic-fast-model');
const config={...gemini.config(),model:'gemini-3.5-flash-lite',timeoutMs:90000};
const results=await analyzeAI(source,['SOC 2'],'Access Control Policy',gemini.request,config);
console.log(JSON.stringify({verified:true,seconds:Math.round((Date.now()-start)/1000),findings:results.length,inScope:results.filter(f=>f.status!=='Not Assessed').length,model:config.model}));
}catch(e){console.log(JSON.stringify({verified:false,seconds:Math.round((Date.now()-start)/1000),code:e.code||'FAILED',message:e.publicMessage||'Verification failed'}));process.exitCode=1;}})();
