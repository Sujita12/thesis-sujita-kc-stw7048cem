window.addEventListener('DOMContentLoaded',()=>{
 let evaluation;
 const q=s=>document.querySelector(s), escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const download=(value,name)=>{const u=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};
 q('#eval-file').onchange=async e=>{try{q('#eval-labels').value=await e.target.files[0].text();}catch(e){q('#eval-output').textContent=e.message;}};
 q('#eval-run').onclick=()=>{try{if(typeof report==='undefined'||!report)throw Error('Open a saved assessment before evaluation.');evaluation=PolicyEvaluation.evaluate(report,JSON.parse(q('#eval-labels').value),q('#eval-name').value.trim());const fmt=n=>n===null?'Undefined':n.toFixed(3);q('#eval-output').innerHTML='<h3>Per-class performance</h3><p>Undefined means there are no applicable observations. Expert classes form matrix rows; predictions form columns.</p><div class="table-scroll"><table><thead><tr><th>Class</th><th>Precision</th><th>Recall</th><th>F1</th><th>FP</th><th>FN</th></tr></thead><tbody>'+evaluation.metrics.map(m=>'<tr><td>'+escape(m.label)+'</td><td>'+fmt(m.precision)+'</td><td>'+fmt(m.recall)+'</td><td>'+fmt(m.f1)+'</td><td>'+m.fp+'</td><td>'+m.fn+'</td></tr>').join('')+'</tbody></table><h3>Confusion matrix</h3><table><thead><tr><th>Expert / predicted</th>'+evaluation.labels.map(l=>'<th>'+escape(l)+'</th>').join('')+'</tr></thead><tbody>'+evaluation.matrix.map((r,i)=>'<tr><th>'+escape(evaluation.labels[i])+'</th>'+r.map(n=>'<td>'+n+'</td>').join('')+'</tr>').join('')+'</tbody></table></div><h3>Disagreements</h3>'+evaluation.scopeComparisons.filter(c=>!c.correct).map(c=>'<p>Scope disagreement '+escape(c.id)+': '+escape(c.predicted)+' / expert '+escape(c.expert)+'</p>').join('')+evaluation.comparisons.filter(c=>!c.correct).map(c=>'<p>'+escape(c.id)+': predicted '+escape(c.predicted)+'; expert '+escape(c.expert)+'</p>').join('');q('#eval-download').disabled=false;}catch(e){evaluation=null;q('#eval-download').disabled=true;q('#eval-output').textContent=e.message;}};
 q('#eval-download').onclick=()=>download(evaluation,'policylens-evaluation.json');
 window.addEventListener("beforeprint",()=>{
   if (typeof report==="undefined" || !report) return;
   let output=q("#print-report");
   if (!output) {output=document.createElement("article");output.id="print-report";document.body.append(output);}
   const summary=assessmentSummary(report);
   const distribution=rows=>rows.map(([name,count])=>escape(label(name))+" "+count).join(" · ");
   output.innerHTML=`<h1>PolicyLens assessment report</h1><h2>${escape(report.name)}</h2>
     <p>${escape(report.framework)} · ${escape(report.category)} · ${escape(report.createdAt)}</p>
     <p>${escape(report.method)} · Model ${escape(report.modelVersion)} · Checklist ${escape(report.datasetVersion)}</p>
     <p>Scope ${escape(report.assessmentMode || "Legacy category scope")} · ${summary.applicable} in scope · ${summary.excluded} excluded or awaiting scope review.</p>
     <p>Coverage describes the policy document. It does not establish implementation or organizational compliance.</p>
     <h2>Automated assessment</h2><p>${distribution(summary.automated)}</p>
     <h2>Analyst review progress</h2><p>${distribution(summary.progress)}</p>
     <h2>Final reviewed coverage</h2><p>${summary.reviewed} of ${summary.applicable} in scope finalized · ${distribution(summary.final)}</p>
     ${report.results.map(finding=>{
       const review=completedReview(finding);
       const manual=[...(review?.evidence || []),...(review?.criteria || []).flatMap(criterion=>criterion.evidence)];
       return `<section><h2>${escape(finding.id)} · ${escape(finding.title)}</h2>
         <p>${escape(finding.framework)} · Scope ${escape(finding.applicability?.status || "Legacy scope")}</p>
         <p>Automated classification ${escape(verificationFailed(finding)?"Unclassified":label(finding.status))}
           · Evidence verification ${escape(finding.evidenceVerification?.status || "Not recorded")}</p>
         <p>${escape(verificationFailed(finding)?"Automated evidence could not be verified against the source.":finding.explanation)}</p>
         <h3>Automated evidence</h3>${finding.excerpts.map(e=>`<p>Section ${escape(e.sectionId)} · Page ${escape(e.page ?? "unavailable")}</p><blockquote>${escape(e.text)}</blockquote>`).join("") || "<p>No automated evidence recorded.</p>"}
         <h3>Analyst decision</h3><p>${escape(analystStatus(finding))} · ${escape(label(review?.finalClassification || "No final classification"))}</p>
         <p>${escape(review?.justification || review?.explanation)} ${escape(review?.notes)}</p>
         ${manual.map(e=>`<p>Manual reference · Section ${escape(e.sectionId)} · Page ${escape(e.page ?? "unavailable")}</p><blockquote>${escape(e.text)}</blockquote>`).join("")}</section>`;
     }).join("")}`;
 });
});

window.addEventListener('DOMContentLoaded',()=>{
 const category=document.querySelector('#category'), status=document.querySelector('#policy-detection');let revision=0,documentRevision=0;
 category.addEventListener('change',()=>revision++);
 async function detect(){const version=++documentRevision,selection=revision;status.textContent='Detecting policy type...';try{const form=new FormData(document.querySelector('#form'));const response=await fetch('/api/detect-policy',{method:'POST',body:form});const result=await response.json();if(!response.ok)throw Error(result.error||'Detection failed');if(version!==documentRevision)return;status.textContent='Detected: '+result.category+'. '+result.reason+' Confirm or change the category before assessment.';if(selection===revision)category.value=result.category==='Other'?'auto':result.category;}catch(e){if(version===documentRevision)status.textContent=e.message;}}
 document.querySelector('#detect-policy').onclick=detect;
 document.querySelector('#file').addEventListener('change',()=>{category.value='auto';revision++;if(document.querySelector('#file').files.length)detect();});
 document.querySelector('#policy-text').addEventListener('change',()=>{if(category.value==='auto' && document.querySelector('#policy-text').value.trim().length>=30)detect();});
});
