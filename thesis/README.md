# PolicyLens

## Organization workspace rollout

PolicyLens now requires sign-in for assessments, policies, findings, evidence, and research records. The server still binds to loopback. The following setup applies to both a new database and an upgrade from the single-user release.

1. Back up the database and private document directory. Stop the earlier application process before switching to the authenticated release.
2. Run `npm run migrate` with the direct migration connection. Migration 010 adds organization membership, sessions, teams, invitations, audit events and tenant policies. It provisions the `policylens_runtime` NOLOGIN role without BYPASSRLS and grants it to the migration login. Migration 011 adds governance and remediation records. Migration 012 adds operational analyst review history.
3. Set `POLICYLENS_BOOTSTRAP_PASSWORD` securely in the shell environment, then run `node scripts/create-workspace.js "Organization name" admin@example.org`. Use a unique password of at least 12 characters. Remove the environment variable after setup.
4. For a single-user upgrade, add `--claim-legacy` to that **first** bootstrap command only when that organization should receive all unassigned historical records. It associates existing assessments, documents, evaluations and benchmarks in one transaction. Legacy records with no organization stay inaccessible through the web UI. No records are automatically assigned to the first account.
5. Start the new server and sign in. The existing browser tabs must reload the application after the server is restarted.

The database login for the server must be a trusted service login admitted to `policylens_runtime`, with privileged access for core authentication transactions. Scoped application queries switch to the restricted role on each transaction and set the organization and authenticated user context. The migration login needs role creation and table ownership privileges. Keep both connection strings on the server. Use an HTTPS reverse proxy for shared access, set `POLICYLENS_PUBLIC_ORIGIN` to the exact HTTPS origin, and set `POLICYLENS_SECURE_COOKIES=true`. Deploy private document storage as a persistent directory and back it up with the database.

The initial release supports one active organization per account, multiple teams, and a single remediation task per finding. Invitations use unguessable seven-day links delivered manually by an administrator. Email delivery, SSO, automated password resets, external notifications, and malware scanning are not configured. Pending submissions are surfaced to reviewers in My Work. Original policy files and evidence attachments stay in private service storage. Approved reviewers decide whether evidence verifies a finding.

Organization administrators configure departments, teams, membership, leadership and enabled frameworks. GRC managers and administrators can assign controls and open findings from reviewed criteria in the assessment panel. Assigned owners and contributors use My Work, while department heads and team leads can view the work they lead. Reviewers can verify, reject, close, reopen or accept risk. The Overview reports persisted documentation coverage, open and overdue work, review queues, department counts and closures. The organization audit history is visible to administrators, GRC managers and auditors.


AI-assisted policy assessment and collaborative governance application. Express/Node.js serves a vanilla JavaScript interface. Phase 4 uses PostgreSQL through pg; JSON files and browser memory are no longer authoritative stores.

The keyword baseline and a configurable Gemini AI review path are implemented. PDF/TXT extraction, physical PDF page references, exact source offsets, versioned original research rubrics, evidence review and expert overrides are preserved. Gemini evaluates semantic policy commitments rather than keyword occurrence; a provider API key is required. OCR, dedicated embedding/classifier models, authoritative framework mappings and measured accuracy remain unavailable. Neither method establishes compliance.

## Live assessment progress

The new-assessment form streams actual backend progress over the same POST request using Accept: application/x-ndjson. It shows upload/preparation, extraction, private source storage, active audit topics, evidence verification, database saving and elapsed time. Gemini processes all in-scope topics in one request, so the panel lists them as audited together while waiting, then counts each validated finding. It does not estimate a percentage or invent per-topic model activity. Results open only after persistence succeeds.

The existing JSON response remains unchanged for API clients that do not request the stream. Streamed requests receive progress frames, optional keepalive heartbeats, and either a final result or error frame. Once streaming headers are sent, application errors are represented by an error frame with their status, rather than changing HTTP status. Disconnects are reported by the frontend with a reminder to check history; the backend may finish and save after the page disconnects. Progress is live for the current request and is not replayed after a reload. Persistent assessment status/history remains available.

Tests hold a mocked Gemini request open to prove that active-topic progress arrives before provider completion. They also verify ordered stages, verified counts, terminal errors, database completion, fragmented Unicode frames and disconnected-stream handling.

## Gemini AI review

1. Create a Gemini API key in [Google AI Studio](https://aistudio.google.com/api-keys).
2. Add it locally to GEMINI_API_KEY in the ignored .env.local file. The key is configured locally; do not commit it or put it in frontend code.
3. GEMINI_MODEL defaults to gemini-3.1-flash-lite and can be changed to another model that supports generateContent and JSON-schema structured outputs.
4. Restart npm start (or allow the dev server to restart), then open New assessment. Gemini is selected automatically when configured; keyword screening remains available.
5. Select a document/framework/category and analyze it. Gemini sends the extracted policy text and original research rubric to Google. Requests may incur provider charges. Review the provider's data-use terms for your account before sending sensitive policies.
6. Inspect the AI explanation, unresolved criteria and highlighted exact citations, then save an analyst decision. Findings and reviews persist in Neon.

The API accepts method=gemini or method=keyword. /api/methods reports configuration availability, not a successful live provider health check; invalid credentials, quota limits, blocked responses, invalid citations and incomplete outputs fail explicitly. /api/requirements?method=gemini returns research-ai-rubric-1.1, with separately assessed criteria for material clauses. The keyword checklist remains research-checklist-1.0.

AI input is limited to 120,000 extracted UTF-16 characters and 400 sections, with no silent truncation. GEMINI_TIMEOUT_MS controls the request deadline (1,000�600,000 ms); GEMINI_THINKING_LEVEL selects low, medium, high or default. Gemini 3/4 models default to low thinking to reduce latency; other model families retain provider defaults unless explicitly configured. Prompt version evidence-policy-review-3.0 requests structured criterion findings and short exact citations. Request settings are retained with model metadata. Google documents the latency tradeoff in its [thinking guidance](https://ai.google.dev/gemini-api/docs/generate-content/thinking). The initial request has a configurable 180-second timeout by default and a 16,000 output-token limit. Each requirement that fails validation may be retried once using its original source chunks. Larger documents must be split. No Gemini Files API upload, web search, tool execution or external enrichment occurs.

The engine evaluates each in-scope requirement against its material criteria. **Present** requires source-linked support for every criterion. **Partial** requires uncontested full or partial support for at least one criterion while the overall requirement remains unestablished. **Absent** requires explicit negative evidence for every criterion. **Insufficient Evidence** covers cases with no supported criteria and incomplete negative evidence, including silence and ambiguity.

The server validates source identifiers and exact quote offsets, derives the classification, and retains the model's original answer. A uniquely aligned whitespace variation is stored as the exact extracted substring. Quotes for explicit nonimplementation are required. Evidence that still fails verification after retry is retained as an unclassified verification failure. A located passage establishes traceability. Semantic relevance and implementation claims still require analyst judgment.

The review panel links the document name and physical PDF page to the stored original. Extracted context highlights exact verified offsets. Native PDF viewers receive a page link and may display the page without highlights. The document checksum serves as the version identifier.

Results retain provider, requested and resolved model versions, response ID, usage when returned, prompt version/hash, source/rubric hashes, request limits, timestamps and duration. The assessment's model version is updated to the returned resolved model. Failed analyses retain pre-request hashes, status and a sanitized error. Original predictions remain immutable; expert reviews are append-only. Model responses can still be influenced by document instructions or misinterpret meaning despite the system instruction treating the policy as untrusted data. Expert review and a labeled evaluation dataset remain necessary; no accuracy improvement is claimed as measured.

Gemini integration and error handling are tested with mocked provider responses, including HTTP/database persistence, exact evidence, expert overrides, invalid responses, blocked/truncated outputs, quota errors and timeouts. A live Gemini request using synthetic access-policy text succeeded with gemini-3.8-flash: eight findings were validated, including one in-scope finding with exact source evidence. The running app also reports Gemini configured. No user policy was submitted in this verification. Existing Neon connection strings and branch selection are preserved.

Implementation follows Google's [generateContent API reference](https://ai.google.dev/api/generate-content), [structured output guidance](https://ai.google.dev/gemini-api/docs/structured-output) and [model catalog](https://ai.google.dev/gemini-api/docs/models).

### Analyst review workspace

Each in-scope AI finding lists Supported, Partially Supported, Unverified or Contradicted criteria. The engine validates cited source offsets and checks the stated status against the cited evidence relationships. It builds the control rationale from those findings and retains the model's proposed classification for comparison. Conflicting source passages remain visible, flag the criterion for analyst review, and prevent it from establishing presence or absence. Unverified and partially supported criteria include neutral clarification questions.

Open an assessment and choose **Review findings**. Pending verification failures appear first. Search by requirement or framework, or filter for pending, completed, failed verification, and overridden findings. The selected finding stays visible in the list. Select **View source** on a criterion to inspect its references, navigate by page and section, or use **Find next match**. Select text in the source viewer and choose **Attach selected evidence**. The action identifies the target criterion, and the row shows the attached excerpt. Remove or inspect references in the source panel. **Show surrounding context** expands a highlighted excerpt to its full section. The original file opens using its authenticated link.

Administrators and GRC managers can confirm a criterion individually or use **Accept verified suggestions** to confirm all pending criteria with verified, non-conflicting evidence. Failed, conflicting and unverified criteria still need a judgment. **Unverified** is an explicit analyst decision when the policy lacks sufficient evidence. Completing a review requires a decision on each required criterion and source references for material manual judgments. Explain changes to verified decisions or decisions that resolve conflicting evidence in the row's justification editor.

The final classification follows the suggestion until the analyst chooses an override. The form retains saved overrides and shows their justification when they differ from the suggestion. **Save and next** finalizes and advances to the next in-scope finding. **Save review** stays on the current finding, and **Save draft** allows incomplete decisions. The persistent action bar reports missing inputs and unsaved changes. The session supplies reviewer identity. Auditors can inspect reviews and source evidence. Use **Wider source panel** on desktop or the Findings, Assessment and Source controls on smaller screens.

The results page and print report show automated outcomes, review progress and final analyst coverage. In-scope findings form the denominator. Historical records without scope metadata remain visible under legacy scope. A draft on a previously finalized finding appears as in progress while the prior final decision remains in coverage. A verification failure has its own category and diagnostics. Manual review can finish despite a verification failure, with the original failure and model provenance retained. The authenticated JSON export includes the operational history and `reviewSummary`.

#### Persistence and review authorization

`POST /api/assessments/:id/findings/:finding/analyst-review` accepts `Draft` or `Completed`, a revision ID (or null for the first save), criterion decisions, source offsets, notes, a final classification or null to accept the suggestion, and override justification. A draft may store a criterion with a null decision while its evidence is being collected. The server validates source offsets, derives quotation text and page metadata, and checks completion using the same criteria as the browser. The existing aggregation function calculates the suggestion. The review revision, workspace audit event and finalized coverage update commit in one PostgreSQL transaction. The assessment row lock serializes writes. A stale revision returns HTTP 409. **Load latest review** reloads the finding after the analyst confirms discarding unsaved edits. This refinement uses the existing review schema.

Migration 012 applies forced row-level security to the append-only `analyst_reviews` table. Runtime read access follows the finding's organization and assessment permissions. Insert access requires an administrator or GRC manager and the authenticated actor ID. Earlier criterion and expert review endpoints and data remain available for compatibility. The operational workflow writes only to its new history and does not supply independent human labels to research evaluation. The source-only benchmark annotation route, immutable snapshots and adjudication records keep their existing method.

## Neon setup

The app is linked through .neon to project noisy-feather-05265007 in organization org-hidden-dawn-67773761 (production branch). Neon CLI stores credentials in ignored .env.local. The server loads .env.local before .env; existing shell variables take precedence. Migrations accept the CLI-generated DATABASE_URL_UNPOOLED as an alternative to DIRECT_DATABASE_URL. Never commit these env files.


Neon PostgreSQL is the selected database. The existing Express backend and pg driver connect directly using PostgreSQL; no provider-specific SDK or browser database credentials are needed.

1. Create or select a Neon project and a dedicated PolicyLens database/branch. This code does not provision a service.
2. Open **Connect** in the Neon console. Select the correct branch, database and owner role. Copy the pooled connection URI (hostname contains -pooler) for DATABASE_URL.
3. Turn **Connection pooling** off and copy the direct URI for DIRECT_DATABASE_URL. Both URIs must point to the same branch and database.
4. Run npm install. Copy .env.example to .env and replace the placeholders locally. URL-encode special characters in the password and use sslmode=verify-full for verified TLS. Keep credentials out of chat and frontend code. A custom CA is normally unnecessary; DATABASE_SSL_CA_FILE remains available for custom trust configurations.
5. Run npm run migrate. The migration CLI selects DIRECT_DATABASE_URL when supplied, otherwise DATABASE_URL for local PostgreSQL compatibility. Use an owner connection: the migrations create tables, functions, triggers and row-level security settings. Do not separately apply these SQL files through another migration system.
6. For previous JSON history, back up data/ and run npm run import:json.
7. Run npm start, open http://localhost:3000 and check /api/health. Upload, review, restart the application and reopen the assessment to verify live persistence.

The app uses a small pg connection pool and a 15-second connection timeout to allow for a suspended Neon compute waking up. Transactions continue to use a single checked-out client. Schema migrations use the direct endpoint, following [Neon's connection pooling guidance](https://neon.com/docs/connect/connection-pooling).

Migration 003 retains its historical filename, 003_supabase_access.sql, to preserve migration checksums and history. Its PostgreSQL RLS settings are portable to Neon. Provider-specific role revocations execute only if those roles exist. No provider SDK is required. The server must use the table owner or a role with explicitly designed policies and grants; RLS without policies blocks ordinary non-owner roles.

Use a dedicated database to avoid name conflicts with unrelated tables. Originals remain in private server-side storage. The application authenticates workspace users and authorizes access independently of the database hosting provider.

Local PostgreSQL also remains supported: create a dedicated database and login role, set DATABASE_URL to its local URI, omit DIRECT_DATABASE_URL, then run the same migration/start commands. No paid service is provisioned.

Live Neon verification succeeded: direct PostgreSQL connection, all three migrations (11 public tables), and pooled application health/history endpoints. Credentials are stored only in ignored .env.local. The full assessment/review workflow remains covered by isolated PGlite tests; no sample assessment was inserted into the production Neon branch.

Environment variables:

| Variable | Meaning |
| --- | --- |
| DATABASE_URL | Required server-only runtime connection URI; use Neon pooled endpoint. No fallback to JSON. |
| DIRECT_DATABASE_URL | Direct Neon URI used by the migration CLI; must point to the same database/branch. |
| DATABASE_SSL_CA_FILE | Optional server-side CA certificate path; verification remains enabled. |
| POLICYLENS_STORAGE_DIR | Private original-document directory; default private-documents/. |
| POLICYLENS_DATA_DIR | Legacy JSON import directory; default data/. |
| PORT | Local HTTP port; default 3000. |

Use a TLS-enabled PostgreSQL connection with certificate verification for remote deployments. Never disable certificate verification to fix a connection problem.

## Persistence and research integrity

migrations/001_initial.sql defines documents, ordered source sections, versioned frameworks and requirement snapshots, assessments, assessment-framework relationships, automated findings, evidence, append-only expert reviews and assessment events. Migration 002 adds database guards for evidence belonging to the assessment source, review consistency and immutable predictions, reviews and evidence.

Every analysis records method, model version, checklist version, parameters, timestamps and lifecycle status. Human changes append a new review and event; they do not replace the automated label. Reviews are serialized per assessment using a database row lock. Current decisions come from the latest review sequence; previous decisions remain in expert_reviews.

A validated extraction and original file are stored before processing. Findings and evidence commit atomically, followed by completed status. Analysis failures retain a failed assessment and event rather than showing success. Validation/extraction failures return 400 without creating an assessment. Migration 008 adds Insufficient Evidence to the classification constraints and adds Approved, Rejected, and Needs Clarification to the review states. It also adds optional human evidence audit counts. Legacy labels and decisions keep their stored values. Reviewer identifiers are self-reported. An abrupt process termination can leave a processing assessment; automatic recovery/background jobs are not implemented. Never infer completion from that state.

Legacy import preserves labels, decisions, source offsets, identifiers and available versions. Missing versions are explicitly legacy-unversioned. Missing original uploads are not invented: imported records have a null storage reference and a checksum of the retained extracted text. Older sentence evidence is retained as exact source sections. Existing assessment IDs are skipped on reruns. Unsupported or inconsistent records stop the import with an error and leave source files intact. Import uses per-record creation and completion transactions; if it fails after creation the failed record remains for investigation and subsequent runs skip it. Resolve that record before retrying; no automatic destructive replacement occurs.

## APIs

API endpoints return JSON by default. The original-source route streams PDF or TXT bytes. Errors have an error field and appropriate HTTP status. No credentials or original-file paths are returned.

| Endpoint | Operation |
| --- | --- |
| POST /api/documents | Multipart file or text upload, extraction and private storage; returns documentId (201). |
| POST /api/assessments | Create and run an assessment from multipart file/text or JSON documentId, framework, category and method. |
| POST /api/analyze | Compatible combined upload/analysis endpoint used by the existing UI. |
| GET /api/assessments | Database assessment history and review counts. |
| GET /api/assessments/:id | Assessment, extracted source, findings and current reviews. |
| GET /api/assessments/:id/status | Actual processing status and available error. |
| GET /api/assessments/:id/findings | Automated findings and current decisions. |
| GET /api/assessments/:id/findings/:finding/evidence | Exact persisted source evidence. |
| PATCH /api/assessments/:id/findings/:finding | Append a review with reviewer identifier, status, final classification, rationale, notes, follow-up and optional evidence audit counts. Legacy actions remain supported. |
| PATCH /api/assessments/:id/findings/:finding/criteria/:criterion | Append a criterion override with status, reviewerIdentifier and reason. |
| GET /api/assessments/:id/source | Return the original private document after verifying its SHA-256 checksum. |
| GET /api/evaluations/development | Run and return the reproducible 100-case scripted validator benchmark. |
| GET /api/assessments/:id/export | Download the database record as JSON. |
| GET /api/requirements, /api/methods | Versioned checklist and actual engine availability. |
| GET /api/health | Database connectivity check; 503 on unavailable service. |

framework is ISO 27001, SOC 2 or Both frameworks. method is keyword. Category must match the existing UI options. Overrides require a different valid classification and explanation. Notes-only changes preserve omitted fields. Review input is restricted to known fields, string lengths and boolean flags.

The frontend retains its design, retrieves history and records through APIs, saves reviews to PostgreSQL, exports from the server and includes the assessment ID in result URLs for refresh/reopening. Failed and processing records show their real status and zero findings rather than fabricated results.

## Private document storage and retention

lib/storage.js is the local adapter boundary for eventual private object storage. It generates UUID keys, accepts only constrained keys, uses exclusive creation and never serves the document directory through express.static. Original files are served only through the assessment source endpoint. Uploads are limited to one PDF/TXT file, 10 MB, with bounded multipart fields, MIME checks, UTF-8/binary validation and PDF signature validation. Pasted text is retained as a private TXT original. Malformed/scanned PDF extraction fails explicitly; extraction is synchronous and has no worker timeout or malware scanner.

Original files and research records are retained indefinitely by default. No public original-download endpoint or automatic destructive retention job exists. The storage remove operation validates keys and is used to clean unreferenced files when persistence fails. A process crash between filesystem write and database commit may leave an orphan; reconcile against documents.storage_reference before any manual removal. Full research deletion requires an explicitly approved administrative retention procedure because immutable research tables prevent ordinary destructive changes.

The server binds to 127.0.0.1, authenticates workspace sessions and rejects cross-origin writes. Windows directory permissions inherit the user profile ACL; ensure the directory is private to the intended user. Keep originals, database, backups and credentials out of publicly shared/synced locations. The default workspace may be in OneDrive: choose POLICYLENS_STORAGE_DIR outside it for sensitive policies. For shared deployments, configure HTTPS, protect and back up the private document volume, and verify the deployment settings before opening access.

## Research Evaluation

Saved comparisons and multi-document benchmarks score the four classifications against human labels and freeze the engine provenance and results. Present is the positive class for the headline false-positive and false-negative rates. Per-class rates treat each class as positive in turn. Unscored denominators are shown as unavailable.

Automatic evidence metrics count citations located in the extracted source and criterion assertions missing a located citation. The optional analyst evidence audit counts substantiated citations and unsupported claims, including factual claims in the rationale. Human metrics use only audited cases and report their sample size.

The development benchmark contains 100 deterministic synthetic cases and scripted model responses, with 25 expected cases per classification. It exercises the validator using versioned, downloadable fixtures. Genuine model performance requires a separately collected human-reviewed benchmark.

## Verification

Run npm test. Tests create their own temporary PGlite database and document directory, apply real SQL migrations twice, exercise the HTTP APIs and verify document/section storage, evidence offsets, reviews and prediction preservation, exports, database reopen persistence, failed analyses, legacy import idempotence, invalid requests and unsafe storage keys. No user or production database is used. Existing PDF/TXT extraction and baseline regression tests are retained.

Verified: isolated PostgreSQL/PGlite SQL and HTTP integration, plus live Neon TCP/TLS connectivity, migrations and pooled health/history requests. Browser end-to-end behavior remains unverified. Browser verification was attempted but the browser host was unavailable and native control stopped because it could not determine the current URL reliably.
Optional standalone PostgreSQL check: set TEST_DATABASE_URL to a dedicated database whose name ends in _test, then run npm test. This check creates a generated isolated schema, exercises the pg driver, migrations, persistence and reviews, and removes only that schema. It is skipped when no test URL is supplied. Never point it at a production database.
