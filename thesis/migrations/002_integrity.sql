CREATE FUNCTION guard_evidence() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(
 SELECT 1 FROM document_sections s JOIN documents d ON d.id=s.document_id
 JOIN assessment_findings f ON f.id=NEW.finding_id JOIN assessments a ON a.id=f.assessment_id
 WHERE s.id=NEW.source_section_id AND a.document_id=s.document_id
 AND NEW.start_offset=s.start_offset AND NEW.end_offset=s.end_offset AND NEW.excerpt=s.text
 ) THEN RAISE EXCEPTION 'Evidence does not match assessment source section'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER evidence_integrity BEFORE INSERT OR UPDATE ON finding_evidence FOR EACH ROW EXECUTE FUNCTION guard_evidence();
CREATE FUNCTION guard_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM assessment_findings WHERE id=NEW.finding_id AND automated_classification=NEW.original_classification)
 THEN RAISE EXCEPTION 'Original prediction mismatch'; END IF;
 IF NEW.review_status='Confirmed' AND NEW.expert_classification IS DISTINCT FROM NEW.original_classification THEN RAISE EXCEPTION 'Confirmation mismatch'; END IF;
 IF NEW.review_status='Overridden' AND (NEW.expert_classification IS NULL OR NEW.expert_classification=NEW.original_classification OR length(trim(NEW.explanation))=0) THEN RAISE EXCEPTION 'Invalid override'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER review_integrity BEFORE INSERT ON expert_reviews FOR EACH ROW EXECUTE FUNCTION guard_review();
CREATE FUNCTION reject_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Research records are immutable; append a review or new assessment'; END $$;
CREATE TRIGGER immutable_predictions BEFORE UPDATE OR DELETE ON assessment_findings FOR EACH ROW EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER immutable_reviews BEFORE UPDATE OR DELETE ON expert_reviews FOR EACH ROW EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER immutable_evidence BEFORE UPDATE OR DELETE ON finding_evidence FOR EACH ROW EXECUTE FUNCTION reject_mutation();
