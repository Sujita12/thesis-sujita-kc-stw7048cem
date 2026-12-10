(() => {
  const q=(s,root=document)=>root.querySelector(s);
  const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const roleNames={admin:"Organization Admin",grc:"GRC Manager",owner:"Control Owner",contributor:"Contributor",auditor:"Auditor / Read-Only"};
  const statuses=["Open","Assigned","In Progress","Submitted for Review","Verified","Closed","Reopened","Accepted Risk"];
  const priorities=["Low","Medium","High","Critical"];
  const types=["Documentation Gap","Evidence Gap","Implementation Gap","Control Improvement"];
  const names={"my-work":"My Work",findings:"Findings",teams:"Departments & Teams",members:"Members",settings:"Settings"};
  let actor, revision=0;
  const manager=()=>["admin","grc"].includes(actor?.role);
  const reader=()=>manager()||actor?.role==="auditor";
  const admin=()=>actor?.role==="admin";
  const navLink=(key,icon)=>'<a href="#'+key+'" data-page="'+key+'"><i data-lucide="'+icon+'"></i><span>'+names[key]+'</span></a>';
  q('[data-page="overview"]').insertAdjacentHTML("afterend",navLink("my-work","list-todo"));
  q('[data-page="assessments"]').insertAdjacentHTML("afterend",navLink("findings","clipboard-list"));
  q("#sidebar nav").insertAdjacentHTML("beforeend",'<p class="nav-label org-nav">ORGANIZATION</p>'+navLink("teams","network")+navLink("members","users")+navLink("settings","settings"));
  for(const [key,name] of Object.entries(names))
    q("main").insertAdjacentHTML("beforeend",'<section class="page" id="'+key+'" hidden><div class="heading"><h1>'+name+'</h1></div><div class="workspace-content"></div></section>');
  q("#overview").insertAdjacentHTML("beforeend",'<section class="panel" id="organization-dashboard" hidden><h2>Organization reporting</h2><div class="workspace-content"></div></section>');
  q("main > header").insertAdjacentHTML("beforeend",'<div id="workspace-account" hidden><span></span><button class="secondary">Sign out</button></div>');
  document.body.insertAdjacentHTML("beforeend",`
    <div id="workspace-access" class="workspace-access">
      <div class="access-layout">
        <div class="access-brand">
          <div class="access-wordmark"><span class="access-mark" aria-hidden="true"></span>PolicyLens</div>
          <div class="access-intro">
            <p>Policy assessment workspace</p>
            <h2>From policy review to action.</h2>
            <p>Assess policies against compliance frameworks, review evidence, and track findings in one workspace.</p>
          </div>
        </div>
        <section class="access-card" aria-labelledby="access-title">
          <h1 id="access-title">Sign in</h1>
          <p class="access-description"></p>
          <div class="access-form"></div>
          <p role="status" class="access-status"></p>
        </section>
      </div>
    </div>`);
  document.body.classList.add("workspace-locked");

  async function api(path,method="GET",body) {
    const options={method};
    if(body instanceof FormData) options.body=body;
    else if(body!==undefined) {options.headers={"Content-Type":"application/json"};options.body=JSON.stringify(body);}
    const response=await fetch("/api"+path,options);
    const data=await response.json();
    if(!response.ok) throw Error(data.error||"Workspace operation failed.");
    return data;
  }
  const list=values=>[...new Set(values)].map(value=>[value,value]);
  const options=(items,selected)=>items.map(([key,label])=>'<option value="'+esc(key)+'"'+(selected.includes(key)?' selected':'')+'>'+esc(label)+'</option>').join("");
  const select=(label,name,items,value="",multiple=false,blank=false)=>
    '<label>'+label+'<select name="'+name+'"'+(multiple?' multiple size="3"':'')+'>'+
    options((blank?[["","Select…"]]:[]).concat(items),multiple?value:[value])+'</select></label>';
  const field=(label,name,value="",type="text",required=false)=>
    '<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'"'+(required?' required':'')+'></label>';
  const notes=(label,name,value="",required=false)=>'<label>'+label+'<textarea name="'+name+'" maxlength="10000" rows="3"'+(required?' required':'')+'>'+esc(value)+'</textarea></label>';
  const button=label=>'<button type="submit">'+label+'</button>';
  const form=(name,html)=>'<form class="workspace-form" data-action="'+name+'">'+html+'<p role="status"></p></form>';
  const panel=(title,html)=>'<section class="panel"><h2>'+title+'</h2>'+html+'</section>';
  const disclosure=(label,html)=>'<details><summary>'+label+'</summary>'+html+'</details>';
  const table=(cols,rows,empty)=>rows.length?'<div class="table-scroll"><table><thead><tr>'+cols.map(c=>'<th>'+c+'</th>').join("")+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(cell=>'<td>'+cell+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>':'<p>'+empty+'</p>';
  const hidden=(name,value)=>'<input type="hidden" name="'+name+'" value="'+esc(value)+'">';
  const date=value=>value?String(value).slice(0,10):"";
  const time=value=>value?new Date(value).toLocaleString():"";
  const taskLink=(id,label)=>'<a href="#findings/'+encodeURIComponent(id)+'">'+esc(label)+'</a>';
  const fields=data=>Object.fromEntries(data);
  const filled=data=>Object.fromEntries([...data].filter(([,value])=>value!==""));
  const people=(data,roles)=>data.members.filter(row=>row.active&&(!roles||roles.includes(row.role))).map(row=>[row.user_id,row.email]);
  const groups=(data,type)=>data[type].map(row=>[row.id,row.name]);
  function bind(root,actions) {
    for(const element of root.querySelectorAll("form[data-action]")) element.onsubmit=async event=>{
      event.preventDefault();
      if(!actions[element.dataset.action]) return;
      const values=new FormData(element,event.submitter);
      const buttons=[...element.querySelectorAll("button")];
      const message=q('[role="status"]',element);
      buttons.forEach(item=>item.disabled=true);
      message.textContent="";
      try {await actions[element.dataset.action](values);}
      catch(error) {message.className="error";message.textContent=error.message;}
      finally {buttons.forEach(item=>item.disabled=false);}
    };
  }
  function showAccess() {
    const root=q(".access-form");
    const code=location.hash.startsWith("#invite/")?location.hash.slice(8):"";
    const signingUp=location.hash==="#signup";
    const title=code?"Workspace invitation":signingUp?"Create your workspace":"Sign in";
    q("#access-title").textContent=title;
    q(".access-description").textContent=code?"Accept the invitation to join an existing workspace."
      : signingUp?"Set up your account and a new workspace."
      :"Enter your credentials to access your workspace.";
    const password=signingUp
      ? '<input id="access-password" name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required aria-describedby="access-password-hint">'
      : '<input id="access-password" name="password" type="password" autocomplete="current-password" maxlength="128" required>';
    root.innerHTML=code
      ? form("invite",'<p>Use your current password or set a password of at least 12 characters.</p>'+field("Password","password","","password")+
        '<div class="actions"><button name="intent" value="accept">Accept invitation</button><button class="secondary" name="intent" value="decline">Decline invitation</button></div>')
      : form(signingUp?"signup":"login",`
        ${signingUp?'<label>Workspace name<input name="name" autocomplete="organization" maxlength="200" placeholder="Acme Governance" required></label>':""}
        <label>Email address<input name="email" type="email" autocomplete="username" maxlength="200" placeholder="you@example.com" required></label>
        <div><label for="access-password">Password</label>
          <div class="access-password">${password}<button type="button" class="access-reveal" aria-controls="access-password" aria-label="Show password">Show</button></div>
          ${signingUp?'<p class="access-hint" id="access-password-hint">Use 12 to 128 characters.</p>':""}
        </div>
        <button class="access-submit" type="submit">${signingUp?"Create workspace":"Sign in"}</button>
      `)+`<p class="access-switch">${signingUp?'Already have an account? <a href="#login">Sign in</a>':'New to PolicyLens? <a href="#signup">Create a workspace</a>'}</p>`;
    if(code) q('input[type="password"]',root).autocomplete="new-password";
    else q(".access-reveal",root).onclick=event=>{
      const input=q("#access-password",root);
      const show=input.type==="password";
      input.type=show?"text":"password";
      event.currentTarget.textContent=show?"Hide":"Show";
      event.currentTarget.setAttribute("aria-label",show?"Hide password":"Show password");
    };
    bind(root,{
      signup:async values=>{await api("/auth/signup","POST",fields(values));history.replaceState(null,"","/#overview");location.reload();},
      login:async values=>{
        await api("/auth/login","POST",fields(values));
        if(location.hash==="#login") history.replaceState(null,"","/#overview");
        location.reload();
      },
      invite:async values=>{
      await api("/auth/invitation","POST",{code,password:values.get("password"),action:values.get("intent")||"accept"});
      history.replaceState(null,"","/#overview");location.reload();
    }});
  }
  function updateAccount() {q("#workspace-account span").textContent=actor.organization+" | "+roleNames[actor.role];}
  function route() {
    if(!actor) return showAccess();
    const [page,id]=location.hash.slice(1).split("/");
    const key=page||"overview";
    if(key!=="overview" && !Object.hasOwn(names,key))return;
    const root=q("#"+(key==="overview"?"organization-dashboard":key)+" .workspace-content");
    if(!root) return;
    if(key==="overview"&&!reader()) return;
    if(key==="members") return orgMembers(root,++revision);
    if(key==="settings") return orgSettings(root);
    if(key==="findings"&&id) return finding(root,id,++revision);
    return work(root,key,++revision);
  }
  function error(root,exception,cycle) {
    if(cycle===revision) root.innerHTML='<p class="error">'+esc(exception.message)+'</p>';
  }
  async function work(root,key,cycle,criteria={}) {
    root.textContent="Loading workspace…";
    try {
      const params=new URLSearchParams(criteria);
      if(key==="my-work") params.set("view","mine");
      if(key==="teams") params.set("view","team");
      const [data,directory]=await Promise.all([api("/work?"+params),key==="teams"?api("/organization"):null]);
      if(cycle!==revision) return;
      const {metrics}=data;
      const filters=select("Framework","framework",list(["ISO 27001","SOC 2"]),criteria.framework,false,true)+
        select("Department","department",groups(data,"departments"),criteria.department,false,true)+
        select("Team","team",groups(data,"teams"),criteria.team,false,true)+
        select("Owner","owner",data.actors.map(x=>[x.id,x.email]),criteria.owner,false,true)+
        select("Assessment","assessment",data.assessmentOptions||list([...data.controls,...data.findings].map(x=>x.assessment_id)),criteria.assessment,false,true)+
        (key==="overview"?"":select("Status","status",list(statuses),criteria.status,false,true)+
        select("Priority","priority",list(priorities),criteria.priority,false,true)+field("Due by","due",criteria.due,"date"));
      const stats=[["Assessed controls",metrics.assessed],["Complete documentation",metrics.coverage.Present||0],["Partial",metrics.coverage.Partial||0],
        ["Insufficient evidence",metrics.coverage["Insufficient Evidence"]||0],["Open findings",metrics.open],["Overdue tasks",metrics.overdue],["Awaiting review",metrics.pendingReview]];
      const reporting='<p class="help">Documentation coverage uses approved labels when available. Operational compliance requires verification.</p><div class="workspace-stats">'+
        stats.map(([label,value])=>'<div class="stat"><b>'+value+'</b>'+label+'</div>').join("")+'</div><h3>Open findings by department</h3>'+
        table(["Department","Open"],Object.entries(metrics.departmentCounts).map(([k,v])=>[esc(k),v]),"No open findings.")+
        '<h3>Remediation closures</h3>'+table(["Month","Closures"],Object.entries(metrics.trends).map(([k,v])=>[esc(k),v]),"No recorded closures.");
      const controls=table(["Control","Framework","Owner","Department","Coverage","Last review"],data.controls.map(c=>[
        reader()?'<a href="#results/'+encodeURIComponent(c.assessment_id)+'">'+esc(c.title)+'</a>':esc(c.title),
        esc(c.framework),esc(c.owner_email),esc(c.department_name),esc(c.coverage_status),esc(time(c.review_date))]),"No matching assigned controls.");
      const tasks=table(["Finding","Owner","Framework","Status","Priority","Due"],data.findings.map(f=>[
        taskLink(f.id,f.title),esc(f.owner_email),esc(f.framework),esc(f.status),esc(f.priority),esc(date(f.due_date))+
        (f.due_date&&date(f.due_date)<metrics.today&&!["Verified","Closed","Accepted Risk"].includes(f.status)?' <span class="badge Absent">Overdue</span>':"")]),"No matching findings.");
      const requests=table(["Evidence request","Finding"],data.requests.map(r=>[esc(r.description),taskLink(r.finding_id,"Open finding")]),"No pending evidence requests.");
      const activity=table(["Event","Time"],data.activity.map(e=>[taskLink(e.resource,e.event_type.replaceAll("_"," ")),esc(time(e.created_at))]),"No finding activity.");
      root.innerHTML='<form class="table-tools workspace-filters">'+filters+'<button class="secondary">Apply filters</button></form>'+
        (key==="overview"?reporting+disclosure("Organization audit history",'<div id="org-audit"></div>'):(directory?teamDirectory(directory):"")+(key==="findings"?"":panel("Assigned controls",controls))+
        panel("Remediation tasks",tasks)+panel("Pending evidence requests",requests)+(key==="teams"?panel("Team activity",activity):""));
      q(".workspace-filters",root).onsubmit=event=>{event.preventDefault();work(root,key,++revision,filled(new FormData(event.target)));};
      if(directory) bindGroups(root);
      if(key==="overview") q("#org-audit",root).closest("details").addEventListener("toggle",event=>{if(event.target.open)auditPanel(root);});
    } catch(exception){error(root,exception,cycle);}
  }
  function teamDirectory(data) {
    const members=people(data),name=id=>members.find(([key])=>key===id)?.[1];
    function rows(type) {
      const team=type==="teams", key=team?"team_id":"department_id";
      return data[type].map(item=>{
        const leader=team?item.lead_id:item.head_id;
        const assigned=(team?data.teamMembers:data.departmentMembers).filter(row=>row[key]===item.id);
        return [esc(item.name),esc(name(leader)),assigned.map(row=>esc(name(row.user_id))).filter(Boolean).join(", "),
          admin()?disclosure("Edit",form("edit-group",hidden("id",item.id)+hidden("type",type)+field("Name","name",item.name,"text",true)+
            select(team?"Team lead":"Department head","leaderId",members,leader,false,true)+button("Save"))):""];
      });
    }
    return panel("Departments",table(["Name","Head","Members",""],rows("departments"),"No departments.")+
      (admin()?disclosure("Create department",form("department",field("Name","name","","text",true)+button("Create department"))):""))+
      panel("Teams",table(["Name","Lead","Members",""],rows("teams"),"No teams.")+
      (admin()?disclosure("Create team",form("team",field("Name","name","","text",true)+select("Department","departmentId",groups(data,"departments"))+button("Create team"))):""));
  }
  const send=(path,method,transform=fields)=>async data=>{await api(path,method,transform(data));route();};
  function bindGroups(root) {
    bind(root,{department:send("/organization/departments","POST"),team:send("/organization/teams","POST"),
      "edit-group":async values=>{
        const {type,id,name,leaderId}=fields(values);
        await api("/organization/"+type+"/"+id,"PATCH",{name,leaderId:leaderId||null});route();
      }});
  }
  async function orgMembers(root,cycle) {
    if(!admin()){root.textContent="Organization administrators manage membership.";return;}
    try {
      const data=await api("/organization");
      if(cycle!==revision)return;
      const roles=Object.entries(roleNames),depts=groups(data,"departments"),teams=groups(data,"teams");
      const rows=data.members.map(m=>[esc(m.email),esc(roleNames[m.role]),m.active?"Active":"Inactive",
        disclosure("Edit membership",form("member",hidden("id",m.user_id)+select("Role","role",roles,m.role)+
          select("Membership","active",[["true","Active"],["false","Inactive"]],String(m.active))+
          select("Departments","departmentIds",depts,data.departmentMembers.filter(r=>r.user_id===m.user_id).map(r=>r.department_id),true)+
          select("Teams","teamIds",teams,data.teamMembers.filter(r=>r.user_id===m.user_id).map(r=>r.team_id),true)+button("Save membership"))) ]);
      root.innerHTML=panel("Members",table(["Email","Role","Membership",""],rows,"No members."))+
        panel("Invitations",'<p>Share the generated link directly with the intended recipient. Automated email delivery is not configured.</p>'+
          form("invite",field("Email","email","","email",true)+select("Role","role",roles,"contributor")+select("Department","departmentId",depts,"",false,true)+
            select("Team","teamId",teams,"",false,true)+button("Create invitation link"))+
          '<div id="invitation-output" role="status"></div>'+table(["Email","Role","Status","Expires",""],data.invitations.map(invite=>[
            esc(invite.email),esc(roleNames[invite.role]),esc(invite.status),esc(date(invite.expires_at)),
            invite.status==="Pending"?form("revoke",hidden("id",invite.id)+button("Revoke")):""]),"No invitations."));
      bind(root,{member:async data=>{
        await api("/organization/members/"+data.get("id"),"PATCH",{role:data.get("role"),active:data.get("active")==="true",
          departmentIds:data.getAll("departmentIds"),teamIds:data.getAll("teamIds")});route();
      },invite:async data=>{
        const result=await api("/organization/invitations","POST",filled(data));
        q("#invitation-output").innerHTML='<label>Invitation link<input readonly value="'+esc(location.origin+"/#invite/"+result.code)+'"></label><p>Expires in seven days.</p>';
      },revoke:async data=>{await api("/organization/invitations/"+data.get("id"),"PATCH",{});route();}});
    } catch(exception){error(root,exception,cycle);}
  }
  function setFrameworkOptions() {
    const framework=q('#new select[name="framework"]');
    if(!framework || !actor.frameworks?.length) return;
    for(const option of framework.options) option.disabled=option.value==="Both frameworks"?actor.frameworks.length!==2:!actor.frameworks.includes(option.value);
    if(framework.selectedOptions?.[0]?.disabled) framework.value=actor.frameworks[0];
  }
  function orgSettings(root) {
    if(!admin()){root.textContent="Organization administrators manage settings.";return;}
    root.innerHTML=panel("Organization settings",form("settings",field("Name","name",actor.organization,"text",true)+
      select("Enabled frameworks","frameworks",list(["ISO 27001","SOC 2"]),actor.frameworks,true)+button("Save")));
    bind(root,{settings:async values=>{
      const result=await api("/organization","PATCH",{name:values.get("name"),frameworks:values.getAll("frameworks")});
      actor.organization=result.name;actor.frameworks=result.frameworks;updateAccount();setFrameworkOptions();
      q('[role="status"]',root).textContent="Settings saved.";
    }});
  }
  async function auditPanel(root) {
    const target=q("#org-audit",root);
    try {
      const rows=await api("/organization/audit");
      if(!target?.isConnected)return;
      target.innerHTML=table(["Event","Actor","Resource","Time","Changes"],rows.map(row=>[
        esc(row.event_type.replaceAll("_"," ")),esc(row.actor||"Invitation holder"),esc(row.resource),esc(time(row.created_at)),
        disclosure("View changes",'<pre>'+esc(JSON.stringify({previous:row.previous,updated:row.updated},null,2))+'</pre>')
      ]),"No events recorded.");
    } catch(exception){if(target)target.textContent=exception.message;}
  }
  async function finding(root,id,cycle) {
    root.textContent="Loading finding…";
    try {
      const path="/work/findings/"+encodeURIComponent(id);
      const [data,directory]=await Promise.all([api(path),manager()?api("/organization"):null]);
      if(cycle!==revision)return;
      const f=data.finding;
      const transitions={Open:["Assigned","Accepted Risk"],Assigned:["In Progress","Accepted Risk"],"In Progress":["Accepted Risk"],
        "Submitted for Review":["Verified","In Progress"],Verified:["Closed","Reopened"],Closed:["Reopened"],"Accepted Risk":["Reopened"],Reopened:["Assigned","In Progress","Accepted Risk"]};
      const actions=(transitions[f.status]||[]).filter(s=>f.status==="Submitted for Review"?data.canReview:s==="In Progress"?data.canWork:manager());
      const editable=directory&&!["Closed","Verified","Accepted Risk"].includes(f.status);
      const who=id=>esc(data.actorEmails?.[id]||id);
      const evidence=(f.source_evidence||[]).map(row=>'<blockquote>'+esc(row.text)+'</blockquote><p>'+esc(row.relationship)+' | '+esc(row.documentName)+' | '+(row.page?"Page "+esc(row.page):"Unpaginated")+'</p>').join("");
      const evidencePanel=table(["Artifact","Submission","Uploaded"],data.artifacts.map(item=>[
        '<a href="/api'+path+'/artifacts/'+encodeURIComponent(item.id)+'">'+esc(item.name)+'</a>',esc(item.submission_id||"Draft"),esc(time(item.created_at))
      ]),"No artifacts.");
      root.innerHTML=panel(esc(f.title),'<a href="#findings">All findings</a><p>'+esc(f.id)+' | '+esc(f.finding_type)+' | '+esc(f.priority)+' | '+esc(f.status)+'</p>'+
        '<p>'+esc(f.description)+'</p><p><strong>Control</strong> '+esc(data.control.control_id)+' '+esc(data.control.title)+' | '+esc(data.control.framework)+'</p>'+
        '<p><strong>Owner</strong> '+who(f.owner_id)+' | <strong>Reviewer</strong> '+who(f.reviewer_id)+' | <strong>Due</strong> '+esc(date(f.due_date)||"Unscheduled")+'</p>'+
        '<p><strong>Remediation plan</strong> '+esc(f.remediation_plan||"No plan recorded.")+'</p>'+disclosure("Criterion and source evidence",'<p>'+esc(f.criterion_description)+'</p>'+(evidence||'<p>No exact source passage was recorded.</p>'))+
        (actions.length?form("status",select("Next status","status",actions.map(s=>[s,f.status==="Submitted for Review"&&s==="In Progress"?"Reject and return to work":s]))+
          notes("Decision rationale or comments","comment")+button("Change status")):"")+
        (editable?disclosure("Edit assignment, due date or plan",form("edit",select("Owner","ownerId",people(directory,["admin","grc","owner"]),f.owner_id)+
          select("Reviewer","reviewerId",people(directory,["admin","grc"]),f.reviewer_id)+select("Contributors","contributorIds",people(directory,["admin","grc","owner","contributor"]),f.contributor_ids,true)+
          select("Priority","priority",list(priorities),f.priority)+field("Due date","dueDate",date(f.due_date),"date")+notes("Remediation plan","plan",f.remediation_plan)+button("Save assignment"))):""))+
        panel("Evidence",evidencePanel+(data.canWork&&f.status==="In Progress"?
          form("upload",'<label>Evidence file<input name="file" type="file" required accept=".pdf,.txt,.csv,.json,.png,.jpg,.jpeg"></label>'+button("Upload evidence"))+
          form("submit",notes("Submission notes","notes")+button("Submit for review")):"")+
          '<h3>Submissions</h3>'+table(["Submission","Notes","Date"],data.submissions.map(row=>[esc(row.id),esc(row.notes),esc(time(row.created_at))]),"No submissions.")+
          '<h3>Evidence requests</h3>'+table(["Request","Assignee","Status"],data.requests.map(row=>[esc(row.description),who(row.assignee_id),row.completed_at?"Submitted":"Pending"]),"No evidence requests.")+
          (editable?form("request",select("Assignee","assigneeId",people(directory).filter(([id])=>[f.owner_id,...f.contributor_ids].includes(id)))+
            notes("Evidence request","description","",true)+button("Request evidence")):""))+
        panel("Comments",table(["Author","Comment","Time"],data.comments.map(c=>[who(c.author_id),esc(c.body),esc(time(c.created_at))]),"No comments.")+
          (data.canWork?form("comment",notes("Comment","body","",true)+button("Add comment")):""))+
        panel("Activity history",table(["Event","Actor","Time","Decision"],data.history.map(e=>[
          esc(e.event_type.replaceAll("_"," ")),who(e.actor_id),esc(time(e.created_at)),esc([e.updated?.status,e.updated?.reason].filter(Boolean).join(" | "))
        ]),"No recorded activity."));
      bind(root,{status:send(path+"/status","PATCH"),edit:send(path,"PATCH",data=>({...fields(data),contributorIds:data.getAll("contributorIds")})),
        request:send(path+"/requests","POST"),comment:send(path+"/comments","POST"),upload:send(path+"/artifacts","POST",data=>data),
        submit:send(path+"/submissions","POST")});
    } catch(exception){error(root,exception,cycle);}
  }
  async function populateControl(slot,report,finding) {
    if(!reader() || !slot)return;
    const path="/work/controls/"+encodeURIComponent(report.id)+"/"+encodeURIComponent(finding.id);
    try {
      const [data,directory]=await Promise.all([api(path),api("/organization")]);
      if(!slot.isConnected)return;
      const a=data.assignment, users=people(directory),depts=groups(directory,"departments"),teams=groups(directory,"teams");
      const display=(items,id)=>items.find(row=>row[0]===id)?.[1]||"Unassigned";
      const criteria=finding.criterionAssessments||[];
      slot.innerHTML='<h3>Control ownership</h3><p><strong>Owner</strong> '+esc(display(users,a?.owner_id))+' | <strong>Department</strong> '+esc(display(depts,a?.department_id))+'</p>'+
        (data.findings.length?'<h4>Remediation</h4><ul>'+data.findings.map(f=>'<li>'+taskLink(f.id,f.title)+' <span class="badge">'+esc(f.status)+'</span></li>').join("")+'</ul><a href="#findings">View remediation</a>':'<p><strong>Remediation</strong> Not initiated</p>')+
        (manager()&&(!finding.applicability||finding.applicability.status==="In Scope")?disclosure("Assign Owner",form("assign",
          select("Accountable owner","ownerId",people(directory,["admin","grc","owner"]),a?.owner_id,false,true)+select("Responsible department","departmentId",depts,a?.department_id,false,true)+
          select("Supporting teams","teamIds",teams,a?.team_ids||[],true)+select("Contributors","contributorIds",people(directory,["admin","grc","owner","contributor"]),a?.contributor_ids||[],true)+
          button("Save ownership"))):"")+
        (a&&manager()&&criteria.length?disclosure("Create Finding",form("create",
          select("Criterion","criterionId",criteria.map(c=>[c.id,c.description+" | "+(c.reviewHistory?.[0]?.status||c.status)]),"",false,true)+
          field("Title","title","","text",true)+notes("Description","description","",true)+select("Type","type",list(types),"Evidence Gap")+
          select("Priority","priority",list(priorities),"Medium")+select("Reviewer","reviewerId",people(directory,["admin","grc"]),actor.userId)+
          field("Due date","dueDate","","date")+notes("Remediation plan","plan")+button("Create finding"))):"");
      bind(slot,{assign:async data=>{
        await api(path,"PATCH",{...fields(data),teamIds:data.getAll("teamIds"),contributorIds:data.getAll("contributorIds")});
        await populateControl(slot,report,finding);
      },create:async data=>{
        await api("/work/findings","POST",{...fields(data),controlAssignmentId:a.id});
        await populateControl(slot,report,finding);
      }});
    } catch(exception){if(slot.isConnected)slot.innerHTML='<p class="error">'+esc(exception.message)+'</p>';}
  }
  showAccess();
  window.PolicyWorkspace={populateControl,reviewIdentity:()=>actor?.email,canReview:manager};
  window.addEventListener("hashchange",route);
  q("#workspace-account button").onclick=async()=>{
    try{await api("/auth/logout","POST",{});history.replaceState(null,"","/#overview");location.reload();}
    catch(exception){q("#workspace-account span").textContent=exception.message;}
  };
  window.PolicyWorkspace.ready=api("/auth/session").then(value=>{
    actor=value;
    if(!actor || location.hash.startsWith("#invite/")) return;
    document.body.classList.remove("workspace-locked");
    q("#workspace-account").hidden=false;
    q("#organization-dashboard").hidden=!reader();
    if(!reader()){
      for(const page of ["overview","assessments","library","evaluation"])q('[data-page="'+page+'"]').hidden=true;
      if(!["my-work","findings","teams"].includes(location.hash.slice(1).split("/")[0])) location.hash="#my-work";
    }
    for(const button of document.querySelectorAll("[data-new]")) button.hidden=!manager();
    q('[data-page="members"]').hidden=!admin();
    q('[data-page="settings"]').hidden=!admin();
    updateAccount();setFrameworkOptions();window.lucide?.createIcons();route();
  }).catch(exception=>{q(".access-status").textContent=exception.message;});
})();
