DO $migration$
DECLARE item record;
BEGIN
 CREATE TABLE control_assignments(
  id uuid PRIMARY KEY,org_id uuid NOT NULL REFERENCES organizations(id),finding_key text UNIQUE NOT NULL REFERENCES assessment_findings(id),
  assessment_id uuid NOT NULL REFERENCES assessments(id),control_id text NOT NULL,title text NOT NULL,framework text NOT NULL,
  owner_id uuid NOT NULL,department_id uuid NOT NULL,team_ids uuid[] NOT NULL DEFAULT '{}',contributor_ids uuid[] NOT NULL DEFAULT '{}',
  last_review_at timestamptz,coverage_status text NOT NULL,updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(org_id,id),FOREIGN KEY(org_id,owner_id) REFERENCES organization_members(org_id,user_id),
  FOREIGN KEY(org_id,department_id) REFERENCES departments(org_id,id));
 CREATE TABLE work_findings(
  id uuid PRIMARY KEY,org_id uuid NOT NULL REFERENCES organizations(id),control_assignment_id uuid NOT NULL,criterion_id text NOT NULL,
  criterion_description text NOT NULL,source_evidence jsonb NOT NULL,title text NOT NULL,description text NOT NULL,
  assessment_id uuid NOT NULL REFERENCES assessments(id),control_id text NOT NULL,control_title text NOT NULL,framework text NOT NULL,team_ids uuid[] NOT NULL DEFAULT '{}',
  finding_type text NOT NULL CHECK(finding_type IN ('Documentation Gap','Evidence Gap','Implementation Gap','Control Improvement')),
  priority text NOT NULL CHECK(priority IN ('Low','Medium','High','Critical')),
  owner_id uuid NOT NULL,department_id uuid NOT NULL,reviewer_id uuid NOT NULL,contributor_ids uuid[] NOT NULL DEFAULT '{}',
  due_date date,remediation_plan text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'Open' CHECK(status IN ('Open','Assigned','In Progress','Submitted for Review','Verified','Closed','Reopened','Accepted Risk')),
  UNIQUE(org_id,id),FOREIGN KEY(org_id,control_assignment_id) REFERENCES control_assignments(org_id,id),
  FOREIGN KEY(org_id,owner_id) REFERENCES organization_members(org_id,user_id),
  FOREIGN KEY(org_id,reviewer_id) REFERENCES organization_members(org_id,user_id),
  FOREIGN KEY(org_id,department_id) REFERENCES departments(org_id,id));
 CREATE TABLE evidence_submissions(
  id uuid PRIMARY KEY,org_id uuid NOT NULL,finding_id uuid NOT NULL,submitted_by uuid NOT NULL,notes text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(org_id,finding_id,id),
  FOREIGN KEY(org_id,finding_id) REFERENCES work_findings(org_id,id),
  FOREIGN KEY(org_id,submitted_by) REFERENCES organization_members(org_id,user_id));
 CREATE TABLE remediation_artifacts(
  id uuid PRIMARY KEY,org_id uuid NOT NULL,finding_id uuid NOT NULL,submission_id uuid,uploaded_by uuid NOT NULL,
  name text NOT NULL,storage_key text UNIQUE NOT NULL,sha256 text NOT NULL,mime text NOT NULL,bytes integer NOT NULL CHECK(bytes BETWEEN 1 AND 10485760),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(org_id,finding_id) REFERENCES work_findings(org_id,id),
  FOREIGN KEY(org_id,finding_id,submission_id) REFERENCES evidence_submissions(org_id,finding_id,id),
  FOREIGN KEY(org_id,uploaded_by) REFERENCES organization_members(org_id,user_id));
 CREATE TABLE finding_comments(
  id uuid PRIMARY KEY,org_id uuid NOT NULL,finding_id uuid NOT NULL,author_id uuid NOT NULL,body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),FOREIGN KEY(org_id,finding_id) REFERENCES work_findings(org_id,id),
  FOREIGN KEY(org_id,author_id) REFERENCES organization_members(org_id,user_id));
 CREATE TABLE evidence_requests(
  id uuid PRIMARY KEY,org_id uuid NOT NULL,finding_id uuid NOT NULL,assignee_id uuid NOT NULL,description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),completed_at timestamptz,
  FOREIGN KEY(org_id,finding_id) REFERENCES work_findings(org_id,id),
  FOREIGN KEY(org_id,assignee_id) REFERENCES organization_members(org_id,user_id));
 CREATE INDEX control_assignments_org ON control_assignments(org_id,department_id);
 CREATE INDEX work_findings_org ON work_findings(org_id,department_id,status,due_date);
 CREATE INDEX evidence_submissions_finding ON evidence_submissions(finding_id);
 CREATE INDEX remediation_artifacts_finding ON remediation_artifacts(finding_id);
 CREATE INDEX finding_comments_finding ON finding_comments(finding_id);
 CREATE INDEX evidence_requests_finding ON evidence_requests(finding_id);
 CREATE TRIGGER immutable_submissions BEFORE UPDATE OR DELETE ON evidence_submissions FOR EACH ROW EXECUTE FUNCTION reject_mutation();
 CREATE FUNCTION attach_artifact_once() RETURNS trigger LANGUAGE plpgsql AS $artifact$
 BEGIN
  IF OLD.submission_id IS NOT NULL OR NEW.submission_id IS NULL OR
     to_jsonb(NEW)-'submission_id' IS DISTINCT FROM to_jsonb(OLD)-'submission_id' THEN
   RAISE EXCEPTION 'Submitted artifacts and original file metadata are immutable';
  END IF;
  RETURN NEW;
 END $artifact$;
 CREATE TRIGGER secure_artifact_link BEFORE UPDATE ON remediation_artifacts FOR EACH ROW EXECUTE FUNCTION attach_artifact_once();
 CREATE TRIGGER immutable_comments BEFORE UPDATE OR DELETE ON finding_comments FOR EACH ROW EXECUTE FUNCTION reject_mutation();
 CREATE FUNCTION workspace_assigned(organization uuid, owner uuid, contributors uuid[], permitted text[] DEFAULT ARRAY['owner','contributor']) RETURNS boolean
 LANGUAGE sql STABLE AS 'SELECT workspace_member(organization,permitted) AND (owner=workspace_actor() OR workspace_actor()=ANY(contributors))';
 CREATE FUNCTION workspace_lead(organization uuid, department uuid, teams uuid[]) RETURNS boolean
 LANGUAGE sql STABLE AS 'SELECT workspace_member(organization) AND (EXISTS(SELECT 1 FROM departments d WHERE d.id=department AND d.head_id=workspace_actor()) OR EXISTS(SELECT 1 FROM teams t WHERE t.id=ANY(teams) AND t.lead_id=workspace_actor()))';
 FOR item IN SELECT unnest(ARRAY['control_assignments','work_findings','evidence_submissions','remediation_artifacts','finding_comments','evidence_requests']) AS tab LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',item.tab);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',item.tab);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON %I TO policylens_runtime',item.tab);
 END LOOP;
 CREATE POLICY control_read ON control_assignments FOR SELECT USING (
  workspace_member(org_id,ARRAY['admin','grc','auditor']) OR workspace_assigned(org_id,owner_id,contributor_ids) OR workspace_lead(org_id,department_id,team_ids));
 CREATE POLICY control_write ON control_assignments FOR ALL USING (workspace_member(org_id,ARRAY['admin','grc']))
  WITH CHECK (workspace_member(org_id,ARRAY['admin','grc']) AND EXISTS(SELECT 1 FROM assessments a WHERE a.id=assessment_id AND a.org_id=control_assignments.org_id));
 CREATE POLICY finding_read ON work_findings FOR SELECT USING (
  workspace_member(org_id,ARRAY['admin','grc','auditor']) OR workspace_assigned(org_id,owner_id,contributor_ids)
  OR workspace_lead(org_id,department_id,team_ids));
 CREATE POLICY finding_write ON work_findings FOR INSERT WITH CHECK (workspace_member(org_id,ARRAY['admin','grc']));
 CREATE POLICY finding_update ON work_findings FOR UPDATE USING (workspace_member(org_id,ARRAY['admin','grc']) OR workspace_assigned(org_id,owner_id,contributor_ids));
 FOR item IN SELECT unnest(ARRAY['evidence_submissions','remediation_artifacts','finding_comments','evidence_requests']) AS tab LOOP
  EXECUTE format('CREATE POLICY finding_inherit ON %I FOR SELECT USING (EXISTS(SELECT 1 FROM work_findings f WHERE f.id=%I.finding_id AND f.org_id=%I.org_id))',item.tab,item.tab,item.tab);
  EXECUTE format('CREATE POLICY finding_insert ON %I FOR INSERT WITH CHECK (EXISTS(SELECT 1 FROM work_findings f WHERE f.id=%I.finding_id AND f.org_id=%I.org_id AND (workspace_member(f.org_id,ARRAY[''admin'',''grc'']) OR workspace_assigned(f.org_id,f.owner_id,f.contributor_ids))))',item.tab,item.tab,item.tab);
  IF item.tab IN ('remediation_artifacts','evidence_requests') THEN
   EXECUTE format('CREATE POLICY finding_mutation ON %I FOR UPDATE USING (EXISTS(SELECT 1 FROM work_findings f WHERE f.id=%I.finding_id AND f.org_id=%I.org_id AND (workspace_member(f.org_id,ARRAY[''admin'',''grc'']) OR workspace_assigned(f.org_id,f.owner_id,f.contributor_ids))))',item.tab,item.tab,item.tab);
  END IF;
 END LOOP;
END $migration$;
