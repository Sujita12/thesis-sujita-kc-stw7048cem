const { requirements } = require("./requirements");
const version = "research-ai-rubric-1.1";
const descriptions = [
  [
    ["Define who may access systems.","Define how system access is limited."],
    "Require approval before granting access.",
    "Specify safeguards for privileged access.",
    "Require periodic review or removal of permissions.",
  ],
  [
    ["Define what counts as a security incident.","Identify who handles security incidents."],
    ["Describe how incidents are reported.","Identify who receives incident reports."],
    ["Assign incident response responsibilities.","Specify incident response actions."],
    "Define escalation routes or triggers.",
  ],
  [
    "Define handling rules for sensitive information.",
    "Require encryption for relevant data at rest or in transit.",
    ["Identify what information is confidential.","Define who can access confidential information."],
    "Describe concrete safeguards against unauthorized disclosure.",
  ],
  [
    ["Require backups.","Identify the backup scope or schedule."],
    "Specify how data or systems are restored.",
    "Define recovery responsibilities, priorities or objectives.",
    "Require recovery or backup restoration testing.",
  ],
  [
    "Require security training for relevant personnel.",
    "Describe ongoing security awareness activities.",
    "Identify personnel responsibilities or covered groups.",
    "Specify a recurring training or awareness schedule.",
  ],
  [
    "Require identification of security risks.",
    "Define how security risks are evaluated.",
    "Describe risk treatment or mitigation responsibilities.",
    "Require review or reassessment of risks.",
  ],
  [
    "Specify security events or activity to log.",
    "Require monitoring of security events.",
    ["Define alerting responsibilities.","Define security event response responsibilities."],
    ["Require review of security events or logs.","Require follow-up on findings from the review."],
  ],
  [
    "Define supplier security responsibilities or expectations.",
    "Describe oversight or approval of vendors.",
    "Specify security safeguards required of third parties.",
    "Require assessment or review of third-party risk.",
  ],
];
const rubric = requirements.map((r, i) => ({
  ...r,
  criteria: r.criteria.flatMap((criterion, index) => {
    const clauses = [descriptions[i % descriptions.length][index]].flat();
    return clauses.map((description, part) => ({
      ...criterion,
      id: part ? criterion.id + "-" + (part + 1) : criterion.id,
      description,
    }));
  }),
  source: {
    ...r.source,
    datasetVersion: version,
    wording:
      "Original PolicyLens semantic research rubric; not official framework text or a validated control mapping.",
  },
}));
module.exports = { rubric, version };
