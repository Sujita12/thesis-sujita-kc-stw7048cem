const {bootstrap}=require("../lib/workspace-auth");
const db=require("../lib/db");
const [name,email,...options]=process.argv.slice(2);
if(!name || !email || options.some(option=>option!=="--claim-legacy")) {
  console.error('Usage: node scripts/create-workspace.js "Organization name" admin@example.org [--claim-legacy]');
  process.exitCode=1;
} else bootstrap(name,email,process.env.POLICYLENS_BOOTSTRAP_PASSWORD,options.includes("--claim-legacy"))
  .then(result=>console.log("Created workspace "+result.orgId))
  .catch(error=>{console.error(error.publicMessage || "Workspace setup failed. Check database configuration and whether the email is registered.");process.exitCode=1})
  .finally(()=>db.close());
