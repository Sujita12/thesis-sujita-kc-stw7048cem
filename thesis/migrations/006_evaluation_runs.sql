DO $$ BEGIN
CREATE TABLE evaluation_runs(id uuid PRIMARY KEY,ai_assessment_id uuid NOT NULL REFERENCES assessments(id),keyword_assessment_id uuid NOT NULL REFERENCES assessments(id),dataset_name text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),snapshot jsonb NOT NULL);
ALTER TABLE evaluation_runs ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER immutable_evaluations BEFORE UPDATE OR DELETE ON evaluation_runs FOR EACH ROW EXECUTE FUNCTION reject_mutation();
END $$;
