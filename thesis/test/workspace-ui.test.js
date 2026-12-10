const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const {parseHTML}=require("linkedom");
const html=fs.readFileSync("public/index.html","utf8");
const javascript=fs.readFileSync("public/workspace-ui.js","utf8");
async function mount(hash,actor) {
  const {window,document}=parseHTML(html);
  const routes=[];
  const fetch=async path=>{
    routes.push(path);
    const work={assessmentOptions:[],controls:[],findings:[],requests:[],activity:[],actors:[],teams:[],departments:[],
      metrics:{assessed:0,coverage:{},open:0,overdue:0,pendingReview:0,departmentCounts:{},trends:{}}};
    return {ok:true,json:async()=>path==="/api/auth/session"?actor:work};
  };
  vm.runInNewContext(javascript,{window,document,fetch,FormData,URLSearchParams,location:{hash,origin:"http://127.0.0.1"}});
  await new Promise(resolve=>setImmediate(resolve));
  return {document,routes};
}
test("workspace sign-in and manual invitations render before workspace data is requested",async()=>{
  const guest=await mount("",null);
  assert.ok(guest.document.body.classList.contains("workspace-locked"));
  assert.ok(guest.document.querySelector('[data-action="login"]'));
  assert.deepEqual(guest.routes,["/api/auth/session"]);
  assert.ok(guest.document.querySelector('a[href="#signup"]'));
  const signup=await mount("#signup",null);
  assert.ok(signup.document.querySelector('[data-action="signup"] input[autocomplete="new-password"]'));
  assert.ok(signup.document.querySelector('a[href="#login"]'));
  const invited=await mount("#invite/"+"a".repeat(64),null);
  assert.ok(invited.document.querySelector('[data-action="invite"] button[value="accept"]'));
  assert.ok(invited.document.querySelector('[data-action="invite"] button[value="decline"]'));
});
test("contributor workspace loads personal work and hides organization administration",async()=>{
  const {document,routes}=await mount("#my-work",{role:"contributor",email:"contributor@example.org",organization:"Example",frameworks:[]});
  assert.deepEqual(routes,["/api/auth/session","/api/work?view=mine"]);
  assert.equal(document.body.classList.contains("workspace-locked"),false);
  assert.ok(document.querySelector('[data-page="assessments"]').hidden);
  assert.ok(document.querySelector('[data-page="members"]').hidden);
  assert.match(document.querySelector("#my-work .workspace-content").textContent,/No matching findings/);
});
