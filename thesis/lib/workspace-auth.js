const express = require("express");
const {randomBytes,randomUUID,createHash,scrypt,timingSafeEqual} = require("node:crypto");
const {promisify} = require("node:util");
const db = require("./db");
const derive = promisify(scrypt);
const auth = express.Router();
const cookieName = "policylens_session";
const roles = ["admin","grc","owner","contributor","auditor"];
const managers = ["admin","grc"];
const readers = [...managers,"auditor"];
const expires = days => new Date(Date.now()+days*86400000);
const token = () => randomBytes(32).toString("hex");
const hash = value => createHash("sha256").update(value).digest("hex");
const uuid = value => typeof value==="string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const fail = (status,message) => Object.assign(Error(message),{status,publicMessage:message});
const email = value => {
  if(typeof value!=="string" || value.length>200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) throw fail(400,"Enter a valid email address.");
  return value.trim().toLowerCase();
};
const requiredText = (value,name,max=200) => {
  if(typeof value!=="string" || !value.trim() || value.length>max) throw fail(400,"Enter "+name+".");
  return value.trim();
};
async function passwordHash(password) {
  if(typeof password!=="string" || password.length<12 || password.length>128) throw fail(400,"Use a password between 12 and 128 characters.");
  const salt = randomBytes(16).toString("hex");
  return salt+":"+(await derive(password,salt,64)).toString("hex");
}
async function verify(password,stored) {
  if(typeof password!=="string" || password.length>128 || !stored) return false;
  const [salt,digest] = stored.split(":");
  return timingSafeEqual(await derive(password,salt,64),Buffer.from(digest,"hex"));
}
function audit(c,actor,resource,type,previous=null,updated=null) {
  return c.query("INSERT INTO workspace_events(id,org_id,actor_id,resource,event_type,previous,updated) VALUES($1,$2,$3,$4,$5,$6,$7)",
    [randomUUID(),actor.orgId,actor.userId,resource,type,previous,updated]);
}
function sessionToken(req) {
  const value = req.headers.cookie?.split(";").map(part=>part.trim()).find(part=>part.startsWith(cookieName+"="))?.slice(cookieName.length+1);
  return /^[a-f0-9]{64}$/.test(value || "") ? value : null;
}
const cookieOptions = () => ({httpOnly:true,sameSite:"strict",secure:process.env.POLICYLENS_SECURE_COOKIES==="true",path:"/"});
async function identify(req) {
  const value = sessionToken(req);
  if(!value) return null;
  const {rows} = await db.transaction(c=>c.query(
    "SELECT u.id AS \"userId\",u.email,m.org_id AS \"orgId\",m.role,o.name AS organization,o.enabled_frameworks AS frameworks FROM workspace_sessions s JOIN workspace_users u ON u.id=s.user_id JOIN organization_members m ON m.user_id=u.id AND m.active JOIN organizations o ON o.id=m.org_id WHERE s.token_hash=$1 AND s.expires_at>now() ORDER BY o.created_at,o.id LIMIT 1",
    [hash(value)],
  ));
  return rows[0] || null;
}
async function session(c,userId) {
  const value=token(), expiry=expires(1);
  await c.query("INSERT INTO workspace_sessions VALUES($1,$2,$3)",[hash(value),userId,expiry]);
  return {value,expiry};
}
const attempts = new Map();
function throttle(req,res,next) {
  const now=Date.now(),key=req.ip,entry=attempts.get(key);
  if(entry && entry.until>now && entry.count>=30) return next(fail(429,"Too many authentication attempts. Try again later."));
  if(!entry || entry.until<=now) {
    if(attempts.size>=10000) for(const [ip,item] of attempts) if(item.until<=now) attempts.delete(ip);
    if(attempts.size>=10000) return next(fail(429,"Too many authentication attempts. Try again later."));
    attempts.set(key,{until:now+600000,count:1});
  } else entry.count++;
  next();
}
auth.get("/session",async(req,res)=>res.json(await identify(req)));
auth.post("/signup",throttle,async(req,res)=>{
  const {name,address,digest}=await workspaceCredentials(req.body?.name,req.body?.email,req.body?.password);
  const result=await db.transaction(async c=>{
    const {userId}=await createWorkspace(c,name,address,digest,false);
    return session(c,userId);
  });
  res.cookie(cookieName,result.value,{...cookieOptions(),expires:result.expiry}).status(201).json({signedIn:true});
});
auth.post("/login",throttle,async(req,res)=>{
  const normalized=email(req.body?.email);
  const result=await db.transaction(async c=>{
    const {rows:[user]}=await c.query("SELECT id,password_hash FROM workspace_users WHERE email=$1",[normalized]);
    if(!user || !await verify(req.body.password,user.password_hash)) throw fail(401,"Email or password is incorrect.");
    const {rows}=await c.query("SELECT 1 FROM organization_members WHERE user_id=$1 AND active",[user.id]);
    if(!rows.length) throw fail(403,"This account has no active workspace membership.");
    return session(c,user.id);
  });
  res.cookie(cookieName,result.value,{...cookieOptions(),expires:result.expiry}).json({signedIn:true});
});
auth.post("/logout",async(req,res)=>{
  const value=sessionToken(req);
  if(value) await db.transaction(c=>c.query("DELETE FROM workspace_sessions WHERE token_hash=$1",[hash(value)]));
  res.clearCookie(cookieName,cookieOptions()).json({signedIn:false});
});
auth.post("/invitation",throttle,async(req,res)=>{
  const {code,action,password}=req.body || {};
  if(typeof code!=="string" || !/^[a-f0-9]{64}$/.test(code) || !["accept","decline"].includes(action)) throw fail(400,"Enter a valid invitation code.");
  const result=await db.transaction(async c=>{
    const {rows:[invite]}=await c.query("SELECT * FROM invitations WHERE token_hash=$1 AND status='Pending' AND expires_at>now() FOR UPDATE",[hash(code)]);
    if(!invite) throw fail(404,"The invitation is unavailable or expired.");
    if(action==="decline") {
      await c.query("UPDATE invitations SET status='Declined' WHERE id=$1",[invite.id]);
      await audit(c,{orgId:invite.org_id,userId:null},invite.id,"invitation_declined",{status:"Pending"},{status:"Declined"});
      return null;
    }
    const {rows:[existing]}=await c.query("SELECT * FROM workspace_users WHERE email=$1 FOR UPDATE",[invite.email]);
    const userId=existing?.id || randomUUID();
    if(existing) {
      if(!await verify(password,existing.password_hash)) throw fail(401,"Enter the current password for the invited email address.");
    } else await c.query("INSERT INTO workspace_users VALUES($1,$2,$3)",[userId,invite.email,await passwordHash(password)]);
    if(existing && (await c.query("SELECT 1 FROM organization_members WHERE user_id=$1 AND active AND org_id<>$2",[userId,invite.org_id])).rows.length)
      throw fail(409,"This account already belongs to another organization.");
    const membership=await c.query("INSERT INTO organization_members VALUES($1,$2,$3,true) ON CONFLICT(org_id,user_id) DO UPDATE SET role=EXCLUDED.role,active=true WHERE NOT organization_members.active RETURNING role",[invite.org_id,userId,invite.role]);
    if(!membership.rows.length) throw fail(409,"This account already has active membership.");
    if(invite.department_id) await c.query("INSERT INTO department_members VALUES($1,$2,$3) ON CONFLICT DO NOTHING",[invite.org_id,invite.department_id,userId]);
    if(invite.team_id) await c.query("INSERT INTO team_members VALUES($1,$2,$3) ON CONFLICT DO NOTHING",[invite.org_id,invite.team_id,userId]);
    await c.query("UPDATE invitations SET status='Accepted' WHERE id=$1",[invite.id]);
    await audit(c,{orgId:invite.org_id,userId},invite.id,"invitation_accepted",null,{role:invite.role,department:invite.department_id,team:invite.team_id});
    return session(c,userId);
  });
  if(result) res.cookie(cookieName,result.value,{...cookieOptions(),expires:result.expiry});
  res.json({status:result?"Accepted":"Declined"});
});
async function authenticate(req,res,next) {
  if(process.env.NODE_TEST_CONTEXT && req.app.locals.allowLegacyTestRequests===true) return db.scope({maintenance:true},next);
  const actor=await identify(req);
  if(!actor) throw fail(401,"Sign in to access your workspace.");
  req.actor=actor;
  db.scope(actor,next);
}
function requireRole(req,allowed) {
  if(!allowed.includes(req.actor?.role)) throw fail(403,"Your role does not permit this action.");
}
async function workspaceCredentials(name,address,password) {
  return {name:requiredText(name,"a workspace name"),address:email(address),digest:await passwordHash(password)};
}
async function createWorkspace(c,name,address,digest,claimLegacy) {
    const orgId=randomUUID(),userId=randomUUID();
    const {rowCount}=await c.query("INSERT INTO workspace_users VALUES($1,$2,$3) ON CONFLICT(email) DO NOTHING",[userId,address,digest]);
    if(!rowCount) throw fail(409,"An account already uses this email. Sign in to continue.");
    await c.query("INSERT INTO organizations(id,name) VALUES($1,$2)",[orgId,name]);
    await c.query("INSERT INTO organization_members VALUES($1,$2,'admin',true)",[orgId,userId]);
    if(claimLegacy) {
      for(const table of ["documents","assessments"])
        await c.query("UPDATE "+table+" SET org_id=$1 WHERE org_id IS NULL",[orgId]);
      for(const [table,trigger] of [["evaluation_runs","immutable_evaluations"],["benchmark_datasets","immutable_benchmark_datasets"]]) {
        await c.query("ALTER TABLE "+table+" DISABLE TRIGGER "+trigger);
        await c.query("UPDATE "+table+" SET org_id=$1 WHERE org_id IS NULL",[orgId]);
        await c.query("ALTER TABLE "+table+" ENABLE TRIGGER "+trigger);
      }
    }
    await audit(c,{orgId,userId},orgId,"organization_created",null,{name,claimedLegacy:claimLegacy});
    return {orgId,userId};
}
async function bootstrap(name,address,password,claimLegacy=false) {
  const credentials=await workspaceCredentials(name,address,password);
  return db.transaction(async c=>{
    await c.query("SELECT pg_advisory_xact_lock(704042)");
    return createWorkspace(c,credentials.name,credentials.address,credentials.digest,claimLegacy);
  });
}
module.exports={auth,authenticate,requireRole,roles,managers,readers,fail,email,requiredText,uuid,token,hash,expires,audit,bootstrap};
