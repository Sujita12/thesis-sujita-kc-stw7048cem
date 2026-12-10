const express=require("express");
const {randomUUID}=require("node:crypto");
const {database,transaction}=require("./db");
const {roles,requireRole,fail,email,requiredText,uuid,token,hash,expires,audit}=require("./workspace-auth");
const router=express.Router();
const validId = id => {if(!uuid(id)) throw fail(400,"Invalid record identifier."); return id;};
async function one(c,sql,args,message="Record not found.") {
  const {rows:[row]}=await c.query(sql,args);
  if(!row) throw fail(404,message);
  return row;
}
async function activeMember(c,id) {
  return one(c,"SELECT user_id,role,active FROM organization_members WHERE org_id=workspace_org() AND user_id=$1 AND active",[validId(id)],"Select an active organization member.");
}
async function directory(c) {
  const departments=(await c.query("SELECT * FROM departments ORDER BY name")).rows;
  const teams=(await c.query("SELECT * FROM teams ORDER BY name")).rows;
  return {departments,teams};
}
router.get("/",async (req,res)=>{
  const data=await transaction(async c=>{
    const result=await directory(c);
    if(["admin","grc","auditor"].includes(req.actor.role)) {
      result.members=(await c.query("SELECT m.user_id,m.role,m.active,u.email FROM organization_members m JOIN workspace_users u ON u.id=m.user_id WHERE m.org_id=workspace_org() ORDER BY u.email")).rows;
    } else {
      result.members=(await c.query(`SELECT DISTINCT m.user_id,m.role,m.active,u.email
        FROM organization_members m JOIN workspace_users u ON u.id=m.user_id
        WHERE m.active AND m.org_id=workspace_org() AND (m.user_id=workspace_actor() OR m.user_id IN (
          SELECT tm.user_id FROM team_members tm JOIN teams t ON t.id=tm.team_id WHERE t.lead_id=workspace_actor()
          UNION SELECT dm.user_id FROM department_members dm JOIN departments d ON d.id=dm.department_id WHERE d.head_id=workspace_actor()
        )) ORDER BY u.email`)).rows;
    }
    const ids=result.members.map(member=>member.user_id);
    result.departmentMembers=(await c.query("SELECT * FROM department_members WHERE user_id=ANY($1::uuid[])",[ids])).rows;
    result.teamMembers=(await c.query("SELECT * FROM team_members WHERE user_id=ANY($1::uuid[])",[ids])).rows;
    if(req.actor.role==="admin") result.invitations=(await c.query("SELECT id,email,role,department_id,team_id,status,expires_at FROM invitations WHERE org_id=workspace_org() ORDER BY expires_at DESC")).rows;
    return result;
  });
  res.json(data);
});
router.get("/audit",async(req,res)=>{
  requireRole(req,["admin","grc","auditor"]);
  res.json((await database().query(`SELECT e.resource,e.event_type,e.previous,e.updated,e.created_at,u.email AS actor
    FROM workspace_events e LEFT JOIN workspace_users u ON u.id=e.actor_id ORDER BY e.created_at DESC LIMIT 100`)).rows);
});
router.use((req,res,next)=>{requireRole(req,["admin"]);next();});
router.patch("/",async(req,res)=>{
  const name=requiredText(req.body?.name,"an organization name");
  const frameworks=req.body?.frameworks;
  if(frameworks!==undefined && (!Array.isArray(frameworks) || frameworks.length<1 || frameworks.length>2 || new Set(frameworks).size!==frameworks.length || frameworks.some(key=>!["ISO 27001","SOC 2"].includes(key)))) throw fail(400,"Enable at least one valid framework.");
  const result=await transaction(async c=>{
    const previous=await one(c,"SELECT name,enabled_frameworks FROM organizations WHERE id=workspace_org() FOR UPDATE");
    const next=await one(c,"UPDATE organizations SET name=$1,enabled_frameworks=$2 WHERE id=workspace_org() RETURNING id,name,enabled_frameworks AS frameworks",[name,frameworks??previous.enabled_frameworks]);
    await audit(c,req.actor,next.id,"organization_updated",previous,next);
    return next;
  });
  res.json(result);
});
for(const type of ["departments","teams"]) {
  const team=type==="teams", lead=team?"lead_id":"head_id";
  router.post("/"+type,async(req,res)=>{
    const name=requiredText(req.body?.name,"a name");
    const result=await transaction(async c=>{
      const id=randomUUID();
      let row;
      if(team) {
        const department=await one(c,"SELECT id FROM departments WHERE id=$1",[validId(req.body.departmentId)]);
        row=await one(c,"INSERT INTO teams(id,org_id,name,department_id) VALUES($1,workspace_org(),$2,$3) RETURNING *",[id,name,department.id]);
      } else row=await one(c,"INSERT INTO departments(id,org_id,name) VALUES($1,workspace_org(),$2) RETURNING *",[id,name]);
      await audit(c,req.actor,id,team?"team_created":"department_created",null,row);
      return row;
    });
    res.status(201).json(result);
  });
  router.patch("/"+type+"/:id",async(req,res)=>{
    const id=validId(req.params.id),{name,leaderId}=req.body || {};
    const row=await transaction(async c=>{
      const previous=await one(c,"SELECT * FROM "+type+" WHERE id=$1 FOR UPDATE",[id]);
      const leader=leaderId===undefined ? previous[lead] : leaderId ? (await activeMember(c,leaderId)).user_id : null;
      const updated=await one(c,"UPDATE "+type+" SET name=$1,"+lead+"=$2 WHERE id=$3 RETURNING *",
        [name===undefined?previous.name:requiredText(name,"a name"),leader,id]);
      if(leader) {
        const department=team?previous.department_id:id;
        await c.query("INSERT INTO department_members VALUES(workspace_org(),$1,$2) ON CONFLICT DO NOTHING",[department,leader]);
        if(team) await c.query("INSERT INTO team_members VALUES(workspace_org(),$1,$2) ON CONFLICT DO NOTHING",[id,leader]);
      }
      await audit(c,req.actor,id,team?"team_updated":"department_updated",previous,updated);
      return updated;
    });
    res.json(row);
  });
}
router.patch("/members/:id",async(req,res)=>{
  const id=validId(req.params.id),{role,active,departmentIds,teamIds}=req.body || {};
  if((role!==undefined && !roles.includes(role)) || (active!==undefined && typeof active!=="boolean") ||
    [departmentIds,teamIds].some(ids=>ids!==undefined && (!Array.isArray(ids) || ids.length>100 || ids.some(id=>!uuid(id))))) throw fail(400,"Invalid membership settings.");
  if(id===req.actor.userId && (active===false || (role!==undefined && role!=="admin"))) throw fail(400,"Another administrator must change your administrator role or deactivate your account.");
  const result=await transaction(async c=>{
    await c.query("SELECT id FROM organizations WHERE id=workspace_org() FOR UPDATE");
    const previous=await one(c,"SELECT * FROM organization_members WHERE org_id=workspace_org() AND user_id=$1 FOR UPDATE",[id]);
    const previousDepartments=(await c.query("SELECT department_id FROM department_members WHERE user_id=$1",[id])).rows.map(row=>row.department_id);
    const previousTeams=(await c.query("SELECT team_id FROM team_members WHERE user_id=$1",[id])).rows.map(row=>row.team_id);
    const nextTeams=active===false?[]:teamIds??previousTeams;
    const teams=(await c.query("SELECT id,department_id FROM teams WHERE id=ANY($1::uuid[])",[nextTeams])).rows;
    if(teams.length!==new Set(nextTeams).size) throw fail(400,"Select teams in your organization.");
    const nextDepartments=active===false?[]:[...new Set([...(departmentIds??previousDepartments),...teams.map(team=>team.department_id)])];
    const departments=(await c.query("SELECT id FROM departments WHERE id=ANY($1::uuid[])",[nextDepartments])).rows;
    if(departments.length!==nextDepartments.length) throw fail(400,"Select departments in your organization.");
    await c.query("UPDATE departments SET head_id=NULL WHERE head_id=$1 AND NOT(id=ANY($2::uuid[]))",[id,nextDepartments]);
    await c.query("UPDATE teams SET lead_id=NULL WHERE lead_id=$1 AND NOT(id=ANY($2::uuid[]))",[id,nextTeams]);
    await c.query("DELETE FROM team_members WHERE user_id=$1",[id]);
    await c.query("DELETE FROM department_members WHERE user_id=$1",[id]);
    for(const department of nextDepartments) await c.query("INSERT INTO department_members VALUES(workspace_org(),$1,$2)",[department,id]);
    for(const team of new Set(nextTeams)) await c.query("INSERT INTO team_members VALUES(workspace_org(),$1,$2)",[team,id]);
    const updated=await one(c,"UPDATE organization_members SET role=$1,active=$2 WHERE org_id=workspace_org() AND user_id=$3 RETURNING *",[role??previous.role,active??previous.active,id]);
    await audit(c,req.actor,id,"membership_updated",{...previous,departmentIds:previousDepartments,teamIds:previousTeams},{...updated,departmentIds:nextDepartments,teamIds:nextTeams});
    return updated;
  });
  res.json(result);
});
router.post("/invitations",async(req,res)=>{
  const {role,departmentId,teamId}=req.body || {},address=email(req.body?.email);
  if(!roles.includes(role)) throw fail(400,"Select a valid role.");
  const code=token();
  const result=await transaction(async c=>{
    const team=teamId?await one(c,"SELECT id,department_id FROM teams WHERE id=$1",[validId(teamId)]):null;
    if(team && departmentId && team.department_id!==departmentId) throw fail(400,"The team must belong to the selected department.");
    const department=departmentId?await one(c,"SELECT id FROM departments WHERE id=$1",[validId(departmentId)]):null;
    const row=await one(c,"INSERT INTO invitations(id,org_id,email,token_hash,role,department_id,team_id,expires_at) VALUES($1,workspace_org(),$2,$3,$4,$5,$6,$7) RETURNING id,email,role,department_id,team_id,status,expires_at",
      [randomUUID(),address,hash(code),role,department?.id??team?.department_id??null,team?.id??null,expires(7)]);
    await audit(c,req.actor,row.id,"invitation_created",null,row);
    return row;
  });
  res.status(201).json({...result,code,delivery:"manual"});
});
router.patch("/invitations/:id",async(req,res)=>{
  const row=await transaction(async c=>{
    const updated=await one(c,"UPDATE invitations SET status='Revoked' WHERE id=$1 AND status='Pending' RETURNING id,email,role,status",[validId(req.params.id)]);
    await audit(c,req.actor,updated.id,"invitation_revoked",{status:"Pending"},{status:"Revoked"});
    return updated;
  });
  res.json(row);
});
module.exports={router,one,activeMember,validId};
