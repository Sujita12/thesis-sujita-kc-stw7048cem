DO $$ BEGIN
ALTER TABLE assessment_findings
  DROP CONSTRAINT assessment_findings_automated_classification_check,
  ADD CONSTRAINT assessment_findings_automated_classification_check
  CHECK (automated_classification IN ('Present','Partial','Absent','Insufficient Evidence','Not Assessed'));

ALTER TABLE expert_reviews
  ADD COLUMN evidence_audit jsonb,
  DROP CONSTRAINT expert_reviews_expert_classification_check,
  ADD CONSTRAINT expert_reviews_expert_classification_check
  CHECK (expert_classification IN ('Present','Partial','Absent','Insufficient Evidence','Not Assessed')),
  DROP CONSTRAINT expert_reviews_review_status_check,
  ADD CONSTRAINT expert_reviews_review_status_check
  CHECK (review_status IN ('Pending','Confirmed','Overridden','Uncertain','Approved','Rejected','Needs Clarification')),
  ADD CONSTRAINT expert_reviews_approval_check
  CHECK (review_status <> 'Approved' OR (
    reviewer_identifier IS NOT NULL AND length(trim(reviewer_identifier)) > 0
    AND expert_classification IS NOT NULL AND expert_classification <> 'Not Assessed'
    AND (expert_classification = original_classification OR length(trim(explanation)) > 0)
  )),
  ADD CONSTRAINT expert_reviews_unresolved_check
  CHECK (review_status NOT IN ('Rejected','Needs Clarification') OR
    (expert_classification IS NULL AND reviewer_identifier IS NOT NULL AND length(trim(reviewer_identifier)) > 0));

ALTER TABLE benchmark_labels
  DROP CONSTRAINT benchmark_labels_classification_check,
  ADD CONSTRAINT benchmark_labels_classification_check
  CHECK (classification IN ('Present','Partial','Absent','Insufficient Evidence','Uncertain'));
END $$;
