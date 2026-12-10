DO $migration$ BEGIN
CREATE TABLE analyst_reviews (
  id uuid PRIMARY KEY,
  finding_id text NOT NULL REFERENCES assessment_findings(id),
  actor_id uuid NOT NULL REFERENCES workspace_users(id),
  reviewer text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  sequence bigint GENERATED ALWAYS AS IDENTITY
);
CREATE INDEX analyst_reviews_finding_sequence ON analyst_reviews(finding_id,sequence DESC);
ALTER TABLE analyst_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE analyst_reviews FORCE ROW LEVEL SECURITY;
CREATE POLICY analyst_read ON analyst_reviews FOR SELECT USING (
  EXISTS (SELECT 1 FROM assessment_findings f WHERE f.id=finding_id)
);
CREATE POLICY analyst_write ON analyst_reviews FOR INSERT WITH CHECK (
  actor_id=workspace_actor() AND workspace_member(workspace_org(),ARRAY['admin','grc'])
  AND EXISTS (SELECT 1 FROM assessment_findings f WHERE f.id=finding_id)
);
CREATE TRIGGER immutable_analyst_reviews BEFORE UPDATE OR DELETE ON analyst_reviews
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
GRANT SELECT,INSERT ON analyst_reviews TO policylens_runtime;
GRANT USAGE ON SEQUENCE analyst_reviews_sequence_seq TO policylens_runtime;
END $migration$;
