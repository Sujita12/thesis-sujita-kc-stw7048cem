-- Supabase exposes public-schema tables through its Data API by default.
-- PolicyLens uses a server-side PostgreSQL connection, never browser database access.
DO $$
DECLARE table_name text;
BEGIN
 FOREACH table_name IN ARRAY ARRAY[
 'schema_migrations','documents','document_sections','frameworks',
 'framework_requirements','assessments','assessment_frameworks',
 'assessment_findings','finding_evidence','expert_reviews','assessment_events'
 ] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',table_name);
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
   EXECUTE format('REVOKE ALL ON TABLE %I FROM anon',table_name);
  END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
   EXECUTE format('REVOKE ALL ON TABLE %I FROM authenticated',table_name);
  END IF;
 END LOOP;
END $$;
