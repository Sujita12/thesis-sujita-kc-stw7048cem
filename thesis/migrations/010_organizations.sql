DO $migration$
DECLARE item record;
BEGIN
 CREATE TABLE organizations(id uuid PRIMARY KEY,name text NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 200),enabled_frameworks text[] NOT NULL DEFAULT ARRAY['ISO 27001','SOC 2'] CHECK(cardinality(enabled_frameworks)>0 AND enabled_frameworks <@ ARRAY['ISO 27001','SOC 2']),created_at timestamptz NOT NULL DEFAULT now());
 CREATE TABLE workspace_users(id uuid PRIMARY KEY,email text UNIQUE NOT NULL,password_hash text NOT NULL);
 CREATE TABLE workspace_sessions(token_hash text PRIMARY KEY,user_id uuid NOT NULL REFERENCES workspace_users(id),expires_at timestamptz NOT NULL);
 CREATE TABLE organization_members(
  org_id uuid NOT NULL REFERENCES organizations(id),user_id uuid NOT NULL REFERENCES workspace_users(id),
  role text NOT NULL CHECK(role IN ('admin','grc','owner','contributor','auditor')),active boolean NOT NULL DEFAULT true,
  PRIMARY KEY(org_id,user_id));
 CREATE TABLE departments(
  id uuid PRIMARY KEY,org_id uuid NOT NULL REFERENCES organizations(id),name text NOT NULL,
  head_id uuid,UNIQUE(org_id,id),UNIQUE(org_id,name),FOREIGN KEY(org_id,head_id) REFERENCES organization_members(org_id,user_id));
 CREATE TABLE teams(
  id uuid PRIMARY KEY,org_id uuid NOT NULL,department_id uuid NOT NULL,name text NOT NULL,lead_id uuid,
  UNIQUE(org_id,id),UNIQUE(department_id,name),FOREIGN KEY(org_id,department_id) REFERENCES departments(org_id,id),
  FOREIGN KEY(org_id,lead_id) REFERENCES organization_members(org_id,user_id));
 CREATE TABLE department_members(
  org_id uuid NOT NULL,department_id uuid NOT NULL,user_id uuid NOT NULL,PRIMARY KEY(department_id,user_id),
  FOREIGN KEY(org_id,department_id) REFERENCES departments(org_id,id),FOREIGN KEY(org_id,user_id) REFERENCES organization_members(org_id,user_id));
 CREATE TABLE team_members(
  org_id uuid NOT NULL,team_id uuid NOT NULL,user_id uuid NOT NULL,PRIMARY KEY(team_id,user_id),
  FOREIGN KEY(org_id,team_id) REFERENCES teams(org_id,id),FOREIGN KEY(org_id,user_id) REFERENCES organization_members(org_id,user_id));
 CREATE TABLE invitations(
  id uuid PRIMARY KEY,org_id uuid NOT NULL REFERENCES organizations(id),email text NOT NULL,token_hash text UNIQUE NOT NULL,
  role text NOT NULL CHECK(role IN ('admin','grc','owner','contributor','auditor')),department_id uuid,team_id uuid,
  status text NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending','Accepted','Declined','Revoked')),expires_at timestamptz NOT NULL,
  FOREIGN KEY(org_id,department_id) REFERENCES departments(org_id,id),FOREIGN KEY(org_id,team_id) REFERENCES teams(org_id,id));
 CREATE TABLE workspace_events(
  id uuid PRIMARY KEY,org_id uuid NOT NULL REFERENCES organizations(id),actor_id uuid REFERENCES workspace_users(id),
  resource text NOT NULL,event_type text NOT NULL,previous jsonb,updated jsonb,created_at timestamptz NOT NULL DEFAULT clock_timestamp());
 CREATE INDEX workspace_events_resource ON workspace_events(org_id,resource,created_at DESC);
 CREATE TRIGGER immutable_workspace_events BEFORE UPDATE OR DELETE ON workspace_events FOR EACH ROW EXECUTE FUNCTION reject_mutation();
 ALTER TABLE workspace_users ENABLE ROW LEVEL SECURITY;
 ALTER TABLE workspace_sessions ENABLE ROW LEVEL SECURITY;
 ALTER TABLE invitations ENABLE ROW LEVEL SECURITY;
 ALTER TABLE organization_members ENABLE ROW LEVEL SECURITY;
 CREATE FUNCTION workspace_org() RETURNS uuid LANGUAGE sql STABLE AS
   'SELECT nullif(current_setting(''policylens.org'',true),'''')::uuid';
 CREATE FUNCTION workspace_actor() RETURNS uuid LANGUAGE sql STABLE AS
   'SELECT nullif(current_setting(''policylens.actor'',true),'''')::uuid';
 CREATE FUNCTION workspace_maintenance() RETURNS boolean LANGUAGE sql STABLE AS
   'SELECT coalesce(current_setting(''policylens.maintenance'',true) = ''on'' AND current_setting(''role'',true) <> ''policylens_runtime'',false)';
 CREATE FUNCTION workspace_member(organization uuid, permitted text[] DEFAULT NULL) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path FROM CURRENT AS
   'SELECT workspace_maintenance() OR (organization=workspace_org() AND EXISTS (SELECT 1 FROM organization_members m WHERE m.org_id=organization AND m.user_id=workspace_actor() AND m.active AND (permitted IS NULL OR m.role=ANY(permitted))))';
 FOR item IN SELECT * FROM (VALUES
   ('organizations','id'),('departments','org_id'),('teams','org_id'),('team_members','org_id'),
   ('department_members','org_id'),('workspace_events','org_id')
 ) AS x(tab,org) LOOP
   EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',item.tab);
   EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',item.tab);
   EXECUTE format('CREATE POLICY workspace_isolation ON %I FOR SELECT USING (workspace_member(%I))',item.tab,item.org);
   IF item.tab='workspace_events' THEN
    EXECUTE 'CREATE POLICY workspace_event_write ON workspace_events FOR INSERT WITH CHECK (workspace_member(org_id,ARRAY[''admin'',''grc'',''owner'',''contributor'']) AND actor_id=workspace_actor())';
   ELSE
    EXECUTE format('CREATE POLICY workspace_admin_write ON %I FOR ALL USING (workspace_member(%I,ARRAY[''admin''])) WITH CHECK (workspace_member(%I,ARRAY[''admin'']))',item.tab,item.org,item.org);
   END IF;
 END LOOP;
 FOR item IN SELECT unnest(ARRAY['documents','assessments','evaluation_runs','benchmark_datasets']) AS tab LOOP
   EXECUTE format('ALTER TABLE %I ADD COLUMN org_id uuid DEFAULT workspace_org() REFERENCES organizations(id)',item.tab);
   EXECUTE format('CREATE INDEX ON %I(org_id)',item.tab);
   EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',item.tab);
   EXECUTE format('CREATE POLICY workspace_read ON %I FOR SELECT USING (workspace_member(org_id,ARRAY[''admin'',''grc'',''auditor'']))',item.tab);
   EXECUTE format('CREATE POLICY workspace_write ON %I FOR ALL USING (workspace_member(org_id,ARRAY[''admin'',''grc''])) WITH CHECK (workspace_member(org_id,ARRAY[''admin'',''grc'']))',item.tab);
 END LOOP;
 FOR item IN SELECT * FROM (VALUES
  ('document_sections','documents','document_id'),('assessment_frameworks','assessments','assessment_id'),
  ('assessment_findings','assessments','assessment_id'),('assessment_events','assessments','assessment_id'),
  ('finding_evidence','assessment_findings','finding_id'),('expert_reviews','assessment_findings','finding_id'),
  ('criterion_reviews','assessment_findings','finding_id'),
  ('benchmark_members','benchmark_datasets','dataset_id'),('benchmark_labels','benchmark_members','member_id'),
  ('benchmark_snapshots','benchmark_datasets','dataset_id')
 ) AS x(tab,parent,ref) LOOP
   EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',item.tab);
   EXECUTE format('CREATE POLICY workspace_inherit ON %I FOR SELECT USING (EXISTS (SELECT 1 FROM %I parent WHERE parent.id=%I.%I))',item.tab,item.parent,item.tab,item.ref);
   EXECUTE format('CREATE POLICY workspace_inherit_write ON %I FOR ALL USING (workspace_member(workspace_org(),ARRAY[''admin'',''grc'']) AND EXISTS (SELECT 1 FROM %I parent WHERE parent.id=%I.%I))',item.tab,item.parent,item.tab,item.ref);
 END LOOP;
 CREATE POLICY shared_frameworks_read ON frameworks FOR SELECT USING (workspace_member(workspace_org()));
 CREATE POLICY shared_requirements_read ON framework_requirements FOR SELECT USING (workspace_member(workspace_org()));
 CREATE POLICY shared_frameworks_seed ON frameworks FOR INSERT WITH CHECK (workspace_member(workspace_org(),ARRAY['admin','grc']));
 CREATE POLICY shared_requirements_seed ON framework_requirements FOR INSERT WITH CHECK (workspace_member(workspace_org(),ARRAY['admin','grc']));
 CREATE FUNCTION guard_workspace_links() RETURNS trigger LANGUAGE plpgsql AS $link$
 BEGIN
  IF TG_TABLE_NAME='assessments' THEN
   IF NEW.org_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM documents d WHERE d.id=NEW.document_id AND d.org_id=NEW.org_id) THEN RAISE EXCEPTION 'Assessment source organization mismatch'; END IF;
  ELSIF TG_TABLE_NAME='evaluation_runs' THEN
   IF NEW.org_id IS NOT NULL AND (NOT EXISTS (SELECT 1 FROM assessments a WHERE a.id=NEW.ai_assessment_id AND a.org_id=NEW.org_id)
    OR NOT EXISTS (SELECT 1 FROM assessments a WHERE a.id=NEW.keyword_assessment_id AND a.org_id=NEW.org_id)) THEN RAISE EXCEPTION 'Evaluation organization mismatch'; END IF;
  ELSIF TG_TABLE_NAME='benchmark_members' THEN
   IF NOT EXISTS(SELECT 1 FROM benchmark_datasets b JOIN evaluation_runs e ON e.id=NEW.evaluation_id JOIN documents d ON d.id=NEW.document_id
    WHERE b.id=NEW.dataset_id AND b.org_id IS NOT DISTINCT FROM d.org_id AND b.org_id IS NOT DISTINCT FROM e.org_id) THEN RAISE EXCEPTION 'Benchmark source organization mismatch'; END IF;
  END IF;
  RETURN NEW;
 END $link$;
 CREATE TRIGGER assessment_org_link BEFORE INSERT OR UPDATE OF org_id,document_id ON assessments FOR EACH ROW EXECUTE FUNCTION guard_workspace_links();
 CREATE TRIGGER evaluation_org_link BEFORE INSERT OR UPDATE OF org_id ON evaluation_runs FOR EACH ROW EXECUTE FUNCTION guard_workspace_links();
 CREATE TRIGGER benchmark_org_link BEFORE INSERT ON benchmark_members FOR EACH ROW EXECUTE FUNCTION guard_workspace_links();
 CREATE POLICY member_directory ON organization_members FOR SELECT USING (workspace_member(org_id));
 CREATE POLICY member_admin ON organization_members FOR UPDATE USING (workspace_member(org_id,ARRAY['admin'])) WITH CHECK (workspace_member(org_id,ARRAY['admin']));
 CREATE POLICY user_directory ON workspace_users FOR SELECT USING (EXISTS (SELECT 1 FROM organization_members m WHERE m.user_id=workspace_users.id));
 CREATE POLICY invitation_admin ON invitations USING (workspace_member(org_id,ARRAY['admin']));
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='policylens_runtime') THEN
  CREATE ROLE policylens_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
 END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='policylens_runtime' AND (rolsuper OR rolbypassrls OR rolcanlogin)) THEN
  RAISE EXCEPTION 'Unsafe policylens_runtime role';
 END IF;
 EXECUTE format('GRANT policylens_runtime TO %I',current_user);
 EXECUTE format('GRANT USAGE ON SCHEMA %I TO policylens_runtime',current_schema());
 EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA %I TO policylens_runtime',current_schema());
 EXECUTE format('GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA %I TO policylens_runtime',current_schema());
 REVOKE ALL ON workspace_sessions,schema_migrations FROM policylens_runtime;
 REVOKE ALL ON workspace_users FROM policylens_runtime;
 GRANT SELECT(id,email) ON workspace_users TO policylens_runtime;
END $migration$;
