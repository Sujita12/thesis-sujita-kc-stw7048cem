DO $$ BEGIN
CREATE TABLE benchmark_datasets(id uuid PRIMARY KEY,name text NOT NULL,reviewer_one text NOT NULL,reviewer_two text NOT NULL,CHECK(reviewer_one<>reviewer_two),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE benchmark_members(id uuid PRIMARY KEY,dataset_id uuid NOT NULL REFERENCES benchmark_datasets(id),evaluation_id uuid NOT NULL REFERENCES evaluation_runs(id),document_id uuid NOT NULL REFERENCES documents(id),created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(dataset_id,document_id));
CREATE TABLE benchmark_labels(id uuid PRIMARY KEY,member_id uuid NOT NULL REFERENCES benchmark_members(id),requirement_id text NOT NULL,reviewer text NOT NULL,role text NOT NULL CHECK(role IN ('reviewer','adjudicator')),classification text NOT NULL CHECK(classification IN ('Present','Partial','Absent','Uncertain')),notes text NOT NULL,basis jsonb NOT NULL,sequence bigint GENERATED ALWAYS AS IDENTITY,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE benchmark_snapshots(id uuid PRIMARY KEY,dataset_id uuid NOT NULL REFERENCES benchmark_datasets(id),snapshot jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE benchmark_datasets ENABLE ROW LEVEL SECURITY; ALTER TABLE benchmark_members ENABLE ROW LEVEL SECURITY; ALTER TABLE benchmark_labels ENABLE ROW LEVEL SECURITY; ALTER TABLE benchmark_snapshots ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER immutable_benchmark_datasets BEFORE UPDATE OR DELETE ON benchmark_datasets FOR EACH ROW EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER immutable_benchmark_members BEFORE UPDATE OR DELETE ON benchmark_members FOR EACH ROW EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER immutable_benchmark_labels BEFORE UPDATE OR DELETE ON benchmark_labels FOR EACH ROW EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER immutable_benchmark_snapshots BEFORE UPDATE OR DELETE ON benchmark_snapshots FOR EACH ROW EXECUTE FUNCTION reject_mutation();
END $$;
