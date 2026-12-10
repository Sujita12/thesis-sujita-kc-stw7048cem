DO $$ BEGIN
CREATE TABLE criterion_reviews (
  id uuid PRIMARY KEY,
  finding_id text NOT NULL REFERENCES assessment_findings(id),
  criterion_id text NOT NULL,
  original_status text NOT NULL CHECK (original_status IN ('Supported','Partially Supported','Unverified','Contradicted')),
  analyst_status text NOT NULL CHECK (analyst_status IN ('Supported','Partially Supported','Unverified','Contradicted')),
  reviewer_identifier text NOT NULL CHECK (length(trim(reviewer_identifier)) BETWEEN 1 AND 200),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 10000),
  reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  sequence bigint GENERATED ALWAYS AS IDENTITY
);
CREATE INDEX criterion_reviews_finding_sequence ON criterion_reviews(finding_id,sequence DESC);
ALTER TABLE criterion_reviews ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER immutable_criterion_reviews BEFORE UPDATE OR DELETE ON criterion_reviews
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
END $$;
