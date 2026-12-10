const express=require("express");
const multer=require("multer");
const fs=require("node:fs/promises");
const {randomUUID,createHash}=require("node:crypto");
const {transaction}=require("./db");
const store=require("./store");
const storage=require("./storage");
const {one,activeMember,validId}=require("./organization-routes");
const {managers,readers,requireRole,fail,uuid,requiredText,audit}=require("./workspace-auth");
const router=express.Router();
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:10485760,files:1,fields:0,parts:2}});
const classificationApproval=["Approved","Confirmed","Overridden"];
const priorities=["Low","Medium","High","Critical"];
const types=["Documentation Gap","Evidence Gap","Implementation Gap","Control Improvement"];
const closed=["Verified","Closed","Accepted Risk"];
const manager=req=>managers.includes(req.actor.role);
const isAssigned=(req,f)=>f.owner_id===req.actor.userId || f.contributor_ids.includes(req.actor.userId);
const canWork=(req,f)=>manager(req) || (["owner","contributor"].includes(req.actor.role) && isAssigned(req,f));
const controlRead=(c,id)=>one(c,"SELECT * FROM control_assignments WHERE id=$1",[validId(id)],"Control assignment not found.");
const findingRead=(c,id,lock=false)=>one(c,"SELECT *,due_date::text AS due_date FROM work_findings WHERE id=$1"+(lock?" FOR UPDATE":""),[validId(id)],"Finding not found.");
const due = date => {
  if(date==null || date==="") return null;
  const parsed=typeof date==="string" && /^\d{4}-\d{2}-\d{2}$/.test(date)?new Date(date):null;
  if(!parsed || !Number.isFinite(+parsed) || parsed.toISOString().slice(0,10)!==date) throw fail(400,"Enter a valid due date.");
  return date;
};
const optionalText=(value,name)=>value==null || value==="" ? "" : requiredText(value,name,10000);
const idList = (value=[]) => {
  if(!Array.isArray(value)||value.length>100||value.some(item=>!uuid(item))) throw fail(400,"Select valid organization members or teams.");
  return [...new Set(value)];
};
async function contributors(c,ids) {
  for(const userId of ids) {
    const member=await activeMember(c,userId);
    if(member.role==="auditor") throw fail(400,"Auditors cannot be assigned remediation work.");
  }
  return ids;
}
async function owner(c,id) {
  const member=await activeMember(c,id);
  if(![...managers,"owner"].includes(member.role)) throw fail(400,"Select a control owner or manager.");
  return member.user_id;
}
async function reviewer(c,id) {
  const member=await activeMember(c,id);
  if(!managers.includes(member.role)) throw fail(400,"Select an authorized reviewer.");
  return member.user_id;
}
async function overview(c,req) {
  const actor=req.actor;
  const mine=req.query.view==="mine", team=req.query.view==="team";
  const [controls, findings, requests, actors, groups, departments, teams] = await (async()=>{
    const controls=(await c.query(`SELECT a.*,u.email AS owner_email,d.name AS department_name,
       coalesce(a.last_review_at,(SELECT r.reviewed_at FROM expert_reviews r WHERE r.finding_id=a.finding_key ORDER BY r.sequence DESC LIMIT 1)) AS review_date
       FROM control_assignments a JOIN workspace_users u ON u.id=a.owner_id JOIN departments d ON d.id=a.department_id ORDER BY a.updated_at DESC`)).rows;
    const findings=(await c.query(`SELECT f.*,f.due_date::text AS due_date,u.email AS owner_email,d.name AS department_name
      FROM work_findings f JOIN workspace_users u ON u.id=f.owner_id
      JOIN departments d ON d.id=f.department_id ORDER BY f.due_date NULLS LAST,f.created_at DESC`)).rows;
    return [controls,findings,(await c.query("SELECT * FROM evidence_requests WHERE completed_at IS NULL ORDER BY created_at DESC")).rows,
      (await c.query("SELECT u.id,u.email FROM workspace_users u")).rows,
      (await c.query("SELECT id,resource,event_type,actor_id,created_at FROM workspace_events WHERE event_type LIKE 'finding_%' OR event_type LIKE 'evidence_%' ORDER BY created_at DESC LIMIT 500")).rows,
      (await c.query("SELECT id,name,head_id FROM departments")).rows,(await c.query("SELECT id,department_id,name,lead_id FROM teams")).rows];
  })();
  const leadsDepartment=new Set(departments.filter(d=>d.head_id===actor.userId).map(d=>d.id));
  const leadsTeam=new Set(teams.filter(t=>t.lead_id===actor.userId).map(t=>t.id));
  const authorizedView=r=>mine ? isAssigned(req,r)||r.reviewer_id===actor.userId :
    !team || manager(req) || leadsDepartment.has(r.department_id) || r.team_ids.some(id=>leadsTeam.has(id));
  const matches=r=>authorizedView(r) &&
    (!req.query.owner || r.owner_id===req.query.owner) &&
    (!req.query.department || r.department_id===req.query.department) &&
    (!req.query.team || r.team_ids.includes(req.query.team)) &&
    (!req.query.framework || r.framework===req.query.framework) &&
    (!req.query.assessment || r.assessment_id===req.query.assessment);
  const visibleControls=controls.filter(matches);
  const visibleFindings=findings.filter(r=>matches(r) && (!req.query.status || r.status===req.query.status) &&
    (!req.query.priority || r.priority===req.query.priority) &&
    (!req.query.due || (r.due_date && new Date(r.due_date).toISOString().slice(0,10)<=req.query.due)));
  const ids=new Set(visibleFindings.map(f=>f.id));
  const visibleEvents=groups.filter(event=>ids.has(event.resource));
  const today=(await c.query("SELECT current_date::text AS today")).rows[0].today;
  const overdue=visibleFindings.filter(f=>f.due_date && new Date(f.due_date).toISOString().slice(0,10)<today && !closed.includes(f.status)).length;
  const isOpen=f=>!['Closed','Accepted Risk'].includes(f.status);
  const open=visibleFindings.filter(isOpen).length;
  const pendingReview=visibleFindings.filter(f=>f.status==="Submitted for Review").length;
  const departmentCounts=Object.create(null);
  for(const f of visibleFindings) if(isOpen(f)) departmentCounts[f.department_name]=(departmentCounts[f.department_name]||0)+1;
  const coverage={};
  if(readers.includes(actor.role) && !mine && !team) {
    const assess=(await c.query(`SELECT f.automated_classification, f.assessment_id, f.analysis_metadata,
        coalesce(ar.classification,r.expert_classification,f.automated_classification) AS coverage
        FROM assessment_findings f JOIN assessments a ON a.id=f.assessment_id
        LEFT JOIN LATERAL(SELECT review_status,expert_classification FROM expert_reviews WHERE finding_id=f.id ORDER BY sequence DESC LIMIT 1) r
        ON r.review_status IN ('Approved','Confirmed','Overridden')
        LEFT JOIN LATERAL(SELECT payload->>'finalClassification' AS classification FROM analyst_reviews
          WHERE finding_id=f.id AND payload->>'status'='Completed' ORDER BY sequence DESC LIMIT 1) ar ON true
        WHERE coalesce(f.analysis_metadata->'applicability'->>'status','In Scope')='In Scope'
          AND (f.automated_classification<>'Not Assessed' OR ar.classification IS NOT NULL)
          AND NOT (a.metadata ? 'validationSourceAssessmentId')`)).rows;
    const assignmentKeys=new Set(visibleControls.map(a=>a.assessment_id+":"+a.control_id));
    for(const f of assess) {
      if(req.query.assessment && f.assessment_id!==req.query.assessment || req.query.framework && f.analysis_metadata.framework!==req.query.framework) continue;
      if((req.query.owner||req.query.department||req.query.team) && !assignmentKeys.has(f.assessment_id+":"+f.analysis_metadata.id)) continue;
      coverage[f.coverage]=(coverage[f.coverage]||0)+1;
    }
  }
  const completion=(await c.query(`SELECT resource, to_char(created_at AT TIME ZONE 'UTC','YYYY-MM') AS month,count(*)::int AS total
    FROM workspace_events WHERE resource=ANY($1::text[]) AND event_type='finding_status' AND updated->>'status'='Closed'
    GROUP BY resource,month ORDER BY month`,[[...ids]])).rows;
  const trends={};
  for(const row of completion) trends[row.month]=(trends[row.month]||0)+row.total;
  const assessmentOptions=readers.includes(actor.role)?(await c.query("SELECT id,metadata->>'name' AS name FROM assessments ORDER BY created_at DESC")).rows.map(r=>[r.id,r.name||r.id]):null;
  return {assessmentOptions,controls:visibleControls,findings:visibleFindings,requests:requests.filter(r=>ids.has(r.finding_id) && (!mine || r.assignee_id===actor.userId)),
    activity:visibleEvents.slice(0,50),actors:readers.includes(actor.role)?actors:actors.filter(a=>
      a.id===actor.userId || visibleControls.some(r=>r.owner_id===a.id) || visibleFindings.some(r=>[r.owner_id,r.reviewer_id,...r.contributor_ids].includes(a.id)) ||
      visibleEvents.some(event=>event.actor_id===a.id)),departments,teams,metrics:{coverage,assessed:Object.values(coverage).reduce((n,value)=>n+value,0),
      overdue,open,pendingReview,departmentCounts,trends,today}};
}
router.get("/",async(req,res)=>res.json(await transaction(c=>overview(c,req))));
router.get("/controls/:assessment/:control",async(req,res)=>{
  const result=await transaction(async c=>{
    const {rows:[assignment]}=await c.query("SELECT * FROM control_assignments WHERE assessment_id=$1 AND control_id=$2",
      [validId(req.params.assessment),req.params.control]);
    const findings=assignment?(await c.query("SELECT id,title,status,priority FROM work_findings WHERE control_assignment_id=$1",[assignment.id])).rows:[];
    return {assignment:assignment||null,findings};
  });
  res.json(result);
});
router.patch("/controls/:assessment/:control",async(req,res)=>{
  requireRole(req,managers);
  const aid=validId(req.params.assessment), key=aid+":"+req.params.control;
  const {ownerId,departmentId,teamIds,contributorIds}=req.body || {};
  const result=await transaction(async c=>{
    const finding=await one(c,"SELECT * FROM assessment_findings WHERE id=$1 AND assessment_id=$2",[key,aid]);
    if(finding.analysis_metadata.applicability?.status && finding.analysis_metadata.applicability.status!=="In Scope") throw fail(400,"Only in-scope controls can be assigned.");
    const primary=await owner(c,ownerId);
    const department=await one(c,"SELECT id FROM departments WHERE id=$1",[validId(departmentId)]);
    const teams=idList(teamIds);
    if((await c.query("SELECT id FROM teams WHERE id=ANY($1::uuid[])",[teams])).rows.length!==teams.length) throw fail(400,"Select teams in your organization.");
    const members=await contributors(c,idList(contributorIds));
    const {rows:[previous]}=await c.query("SELECT * FROM control_assignments WHERE finding_key=$1 FOR UPDATE",[key]);
    const operational=(await c.query("SELECT created_at,payload->>'finalClassification' AS classification FROM analyst_reviews WHERE finding_id=$1 AND payload->>'status'='Completed' ORDER BY sequence DESC LIMIT 1",[key])).rows[0];
    const review=(await c.query("SELECT reviewed_at FROM expert_reviews WHERE finding_id=$1 ORDER BY sequence DESC LIMIT 1",[key])).rows[0];
    const next=await one(c,`INSERT INTO control_assignments(id,org_id,finding_key,assessment_id,control_id,title,framework,owner_id,department_id,team_ids,contributor_ids,last_review_at,coverage_status)
        VALUES($1,workspace_org(),$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
        ON CONFLICT(finding_key) DO UPDATE SET owner_id=excluded.owner_id,department_id=excluded.department_id,team_ids=excluded.team_ids,
        contributor_ids=excluded.contributor_ids,last_review_at=excluded.last_review_at,coverage_status=excluded.coverage_status,updated_at=now()
        RETURNING *`,[randomUUID(),key,aid,finding.identifier,finding.analysis_metadata.title,finding.analysis_metadata.framework,primary,department.id,teams,members,
        operational?.created_at||review?.reviewed_at||null,operational?.classification||finding.automated_classification]);
    await audit(c,req.actor,next.id,"ownership_updated",previous,next);
    return next;
  });
  res.json(result);
});
router.post("/findings",async(req,res)=>{
  requireRole(req,managers);
  const b=req.body||{};
  if(!types.includes(b.type)||!priorities.includes(b.priority)) throw fail(400,"Select a finding type and priority.");
  const result=await transaction(async c=>{
    const assignment=await controlRead(c,b.controlAssignmentId);
    const assessment=await store.get(assignment.assessment_id,c);
    const control=assessment?.results.find(f=>f.id===assignment.control_id);
    const criterion=control?.criterionAssessments?.find(item=>item.id===b.criterionId);
    if(!criterion) throw fail(400,"Select a source-linked assessment criterion.");
    const override=criterion.reviewHistory?.[0];
    if(!classificationApproval.includes(control.decision.status) && !override) throw fail(409,"Review the control or criterion before creating a finding.");
    if((override?.status||criterion.status)==="Supported" && !criterion.conflict && b.type!=="Control Improvement") throw fail(400,"Select a criterion with an identified gap, or create a control improvement.");
    if(b.type==="Implementation Gap" && ((override?.status||criterion.status)!=="Contradicted" || criterion.conflict || !criterion.evidence.some(e=>e.relationship==="Contradicts")))
      throw fail(400,"An implementation gap requires explicit, uncontested source evidence of nonimplementation.");
    const primary=await owner(c,b.ownerId||assignment.owner_id);
    const approver=await reviewer(c,b.reviewerId||req.actor.userId);
    const memberIds=await contributors(c,idList(b.contributorIds??assignment.contributor_ids));
    const row=await one(c,`INSERT INTO work_findings(id,org_id,control_assignment_id,criterion_id,criterion_description,source_evidence,title,description,finding_type,priority,
        owner_id,department_id,reviewer_id,contributor_ids,due_date,remediation_plan,assessment_id,control_id,control_title,framework,team_ids)
        VALUES($1,workspace_org(),$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING *`,
      [randomUUID(),assignment.id,criterion.id,criterion.description,JSON.stringify(criterion.evidence),
       requiredText(b.title,"a finding title"),requiredText(b.description,"a finding description",10000),b.type,b.priority,
       primary,assignment.department_id,approver,memberIds,due(b.dueDate),optionalText(b.plan,"a remediation plan"),assignment.assessment_id,assignment.control_id,assignment.title,assignment.framework,assignment.team_ids]);
    await audit(c,req.actor,row.id,"finding_created",null,row);
    return row;
  });
  res.status(201).json(result);
});
router.get("/findings/:id",async(req,res)=>{
  const result=await transaction(async c=>{
    const finding=await findingRead(c,req.params.id);
    const control={id:finding.control_assignment_id,title:finding.control_title,control_id:finding.control_id,framework:finding.framework,assessment_id:finding.assessment_id};
    const query=(table)=>c.query("SELECT * FROM "+table+" WHERE finding_id=$1 ORDER BY created_at DESC",[finding.id]);
    const artifacts=(await c.query("SELECT id,name,bytes,mime,uploaded_by,submission_id,created_at FROM remediation_artifacts WHERE finding_id=$1 ORDER BY created_at DESC",[finding.id])).rows;
    const comments=(await query("finding_comments")).rows;
    const submissions=(await query("evidence_submissions")).rows;
    const requests=(await query("evidence_requests")).rows;
    const history=(await c.query("SELECT event_type,actor_id,previous,updated,created_at FROM workspace_events WHERE resource=$1 ORDER BY created_at DESC",[finding.id])).rows;
    const actors=[finding.owner_id,finding.reviewer_id,...finding.contributor_ids,...comments.map(r=>r.author_id),...history.map(r=>r.actor_id)].filter(Boolean);
    const actorEmails=Object.fromEntries((await c.query("SELECT id,email FROM workspace_users WHERE id=ANY($1::uuid[])",[actors])).rows.map(row=>[row.id,row.email]));
    return {finding,control,artifacts,comments,submissions,requests,history,actorEmails,canWork:canWork(req,finding),
      canReview:manager(req) && (req.actor.role==="admin" || finding.reviewer_id===req.actor.userId)};
  });
  res.json(result);
});
router.patch("/findings/:id",async(req,res)=>{
  requireRole(req,managers);
  const b=req.body||{};
  const result=await transaction(async c=>{
    const old=await findingRead(c,req.params.id,true);
    if(closed.includes(old.status)) throw fail(409,"Reopen the finding before changing its assignment or plan.");
    const primary=b.ownerId?await owner(c,b.ownerId):old.owner_id;
    const approver=b.reviewerId?await reviewer(c,b.reviewerId):old.reviewer_id;
    const members=b.contributorIds?await contributors(c,idList(b.contributorIds)):old.contributor_ids;
    const priority=b.priority??old.priority;
    if(!priorities.includes(priority)) throw fail(400,"Select a valid priority.");
    const next=await one(c,`UPDATE work_findings SET owner_id=$1,reviewer_id=$2,contributor_ids=$3,due_date=$4,remediation_plan=$5,priority=$6
      WHERE id=$7 RETURNING *`,[primary,approver,members,b.dueDate===undefined?old.due_date:due(b.dueDate),
      b.plan===undefined?old.remediation_plan:optionalText(b.plan,"a remediation plan"),priority,old.id]);
    await audit(c,req.actor,old.id,"finding_updated",old,next);
    return next;
  });
  res.json(result);
});
const transitions={
  Open:["Assigned","Accepted Risk"],
  Assigned:["In Progress","Accepted Risk"],
  "In Progress":["Accepted Risk"],
  "Submitted for Review":["Verified","In Progress"],
  Verified:["Closed","Reopened"],
  Closed:["Reopened"],
  "Accepted Risk":["Reopened"],
  Reopened:["Assigned","In Progress","Accepted Risk"],
};
router.patch("/findings/:id/status",async(req,res)=>{
  const {status,comment}=req.body||{};
  const result=await transaction(async c=>{
    const old=await findingRead(c,req.params.id,true);
    if(!transitions[old.status].includes(status)) throw fail(409,"This transition is unavailable from the current status.");
    const workerStart=status==="In Progress" && old.status!=="Submitted for Review";
    const review=old.status==="Submitted for Review";
    if(workerStart ? !canWork(req,old) : !manager(req)) throw fail(403,"You cannot change this finding's status.");
    if(review && req.actor.role!=="admin" && old.reviewer_id!==req.actor.userId) throw fail(403,"Only the assigned reviewer or an administrator can decide this submission.");
    if(status==="Assigned") await owner(c,old.owner_id);
    const reason=status==="Accepted Risk" || (review && status==="In Progress") ? requiredText(comment,"a decision rationale",10000) : optionalText(comment,"review comments");
    const submission=review?await one(c,"SELECT id,submitted_by FROM evidence_submissions WHERE finding_id=$1 ORDER BY created_at DESC LIMIT 1",[old.id]):null;
    const next=await one(c,"UPDATE work_findings SET status=$1 WHERE id=$2 RETURNING *",[status,old.id]);
    await audit(c,req.actor,old.id,"finding_status",{status:old.status},{status,reason,submissionId:submission?.id||null});
    return next;
  });
  res.json(result);
});
router.post("/findings/:id/comments",async(req,res)=>{
  const body=requiredText(req.body?.body,"a comment",10000);
  const result=await transaction(async c=>{
    const row=await findingRead(c,req.params.id);
    if(!canWork(req,row)) throw fail(403,"You cannot comment on this finding.");
    const comment=await one(c,"INSERT INTO finding_comments(id,org_id,finding_id,author_id,body) VALUES($1,workspace_org(),$2,workspace_actor(),$3) RETURNING *",[randomUUID(),row.id,body]);
    await audit(c,req.actor,row.id,"finding_comment",null,{commentId:comment.id});
    return comment;
  });
  res.status(201).json(result);
});
router.post("/findings/:id/requests",async(req,res)=>{
  requireRole(req,managers);
  const description=requiredText(req.body?.description,"an evidence request",10000);
  const assigneeId=validId(req.body?.assigneeId);
  const result=await transaction(async c=>{
    const row=await findingRead(c,req.params.id,true);
    if(closed.includes(row.status)) throw fail(409,"Reopen the finding before requesting evidence.");
    if(![row.owner_id,...row.contributor_ids].includes(assigneeId)) throw fail(400,"Select an assigned member.");
    await activeMember(c,assigneeId);
    const request=await one(c,"INSERT INTO evidence_requests(id,org_id,finding_id,assignee_id,description) VALUES($1,workspace_org(),$2,$3,$4) RETURNING *",[randomUUID(),row.id,assigneeId,description]);
    await audit(c,req.actor,row.id,"evidence_requested",null,request);
    return request;
  });
  res.status(201).json(result);
});
function artifactType(file) {
  const ext=/\.(pdf|txt|csv|json|png|jpe?g)$/i.exec(file?.originalname||"")?.[1].toLowerCase();
  const b=file?.buffer;
  if(!ext || !b?.length) throw fail(400,"Upload a PDF, TXT, CSV, JSON, PNG, or JPEG file up to 10 MB.");
  const type=ext==="jpeg"?"jpg":ext;
  const mime={pdf:"application/pdf",txt:"text/plain",csv:"text/csv",json:"application/json",png:"image/png",jpg:"image/jpeg"}[type];
  let valid;
  if(type==="pdf") valid=b.subarray(0,5).toString()==="%PDF-";
  else if(type==="png") valid=b.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"));
  else if(type==="jpg") valid=b.subarray(0,3).equals(Buffer.from("ffd8ff","hex"));
  else {
    try {const value=new TextDecoder("utf-8",{fatal:true}).decode(b);valid=!value.includes("\0");if(type==="json") JSON.parse(value);}
    catch {valid=false;}
  }
  if(!valid) throw fail(400,"File content does not match its supported extension.");
  return {type,mime};
}
function requireDraft(req,finding) {
  if(!canWork(req,finding)) throw fail(403,"You are not assigned to this finding.");
  if(finding.status!=="In Progress") throw fail(409,"Start work before adding or submitting remediation evidence.");
}
router.post("/findings/:id/artifacts",upload.single("file"),async(req,res)=>{
  const {type,mime}=artifactType(req.file);
  let saved;
  try {
    const artifact=await transaction(async c=>{
      const row=await findingRead(c,req.params.id,true);
      requireDraft(req,row);
      saved=await storage.put(req.file.buffer,type);
      const artifact=await one(c,`INSERT INTO remediation_artifacts(id,org_id,finding_id,uploaded_by,name,storage_key,sha256,mime,bytes)
        VALUES($1,workspace_org(),$2,workspace_actor(),$3,$4,$5,$6,$7) RETURNING id,name,bytes,mime`,
        [randomUUID(),row.id,req.file.originalname.slice(0,255),saved.storageReference,saved.checksum,mime,saved.fileSize]);
      await audit(c,req.actor,row.id,"evidence_uploaded",null,artifact);
      return artifact;
    });
    res.status(201).json(artifact);
  } catch (error) {
    if(saved) await storage.remove(saved.storageReference);
    throw error;
  }
});
router.get("/findings/:id/artifacts/:artifact",async(req,res)=>{
  const artifact=await transaction(c=>one(c,"SELECT * FROM remediation_artifacts WHERE id=$1 AND finding_id=$2",[validId(req.params.artifact),validId(req.params.id)],"Evidence file not found."));
  const bytes=await fs.readFile(storage.resolve(artifact.storage_key)).catch(error=>{if(error.code==="ENOENT")return null;throw error;});
  if(!bytes || createHash("sha256").update(bytes).digest("hex")!==artifact.sha256) throw fail(404,"Evidence file is unavailable.");
  res.set("X-Content-Type-Options","nosniff").attachment(artifact.name).type("application/octet-stream").send(bytes);
});
router.post("/findings/:id/submissions",async(req,res)=>{
  const notes=optionalText(req.body?.notes,"submission notes");
  const result=await transaction(async c=>{
    const row=await findingRead(c,req.params.id,true);
    requireDraft(req,row);
    await reviewer(c,row.reviewer_id);
    const id=randomUUID();
    const assets=(await c.query("SELECT id FROM remediation_artifacts WHERE finding_id=$1 AND uploaded_by=workspace_actor() AND submission_id IS NULL",[row.id])).rows;
    if(!assets.length) throw fail(400,"Upload supporting evidence before submitting.");
    await c.query("INSERT INTO evidence_submissions(id,org_id,finding_id,submitted_by,notes) VALUES($1,workspace_org(),$2,workspace_actor(),$3)",[id,row.id,notes]);
    await c.query("UPDATE remediation_artifacts SET submission_id=$1 WHERE id=ANY($2::uuid[])",[id,assets.map(asset=>asset.id)]);
    await c.query("UPDATE evidence_requests SET completed_at=now() WHERE finding_id=$1 AND assignee_id=workspace_actor() AND completed_at IS NULL",[row.id]);
    await c.query("UPDATE work_findings SET status='Submitted for Review' WHERE id=$1",[row.id]);
    await audit(c,req.actor,row.id,"evidence_submitted",{status:row.status},{status:"Submitted for Review",submissionId:id,artifactIds:assets.map(asset=>asset.id),reviewerId:row.reviewer_id});
    return {id,status:"Submitted for Review"};
  });
  res.status(201).json(result);
});
module.exports=router;
