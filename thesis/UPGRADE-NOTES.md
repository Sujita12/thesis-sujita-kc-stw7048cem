# PolicyLens upgrade

Implemented: responsive metric cards; detail side panel with Escape dismissal; persistent uncertain decisions separate from original predictions; latest-review history counts; source evidence empty state and excerpt grammar; complete print report independent of pagination and filters; expert JSON label upload and entry; multiclass precision, recall, F1, confusion matrix and disagreements; downloadable reproducible evaluation records.

Migration 004 adds Uncertain to the append-only review status constraint. Existing records and classification identifiers remain unchanged; Confirmed is displayed as Accepted. No calibrated confidence or verified official mappings are available, so none are invented.

Evaluation uses only explicit independent labels. Null metrics indicate undefined denominators. Evaluation records are downloaded, not stored centrally.

Remaining: central evaluation dataset storage and cross-assessment aggregation; explicit contradiction extraction; dedicated PDF generation with guaranteed page footers across browsers; full browser/device visual QA and end-to-end live Gemini validation. Print / Save PDF includes all findings, evidence and reviewer notes; page-number margin boxes depend on browser support.

Validation: npm test, JavaScript syntax checks. Existing isolated PostgreSQL HTTP workflow covers uploads, analysis, evidence integrity, reviews, reloads and export. Additional unit tests cover multiclass errors and uncertain decisions.

## Policy-aware scope implementation

Policy-Specific Assessment is the new form default. Detection is a transparent phrase-signal heuristic using title/opening text/content, with ambiguous categories requiring scope review. Analysts can override before assessment. All eight requested policy types are supported. Older API clients omitting assessmentMode retain legacy category behavior.

policy-scope-1.0 adds twelve access lifecycle requirements per framework and versioned applicability reasons. These are research criteria, not verified official control mappings. Only applicable findings enter the default table and coverage distribution; exclusions remain in a separate expandable section. Full Framework Coverage Assessment includes the broader checklist and labels missing clauses as not addressed in this document.

Detection, selected category, mode, applicable IDs and applicability decisions persist in existing JSON metadata; no schema change is necessary. Original model classifications and criterion-derived classifications remain distinct. Any model disagreement is shown in the detail panel. Clause evaluation accepts optional independent applicability annotations and reports scope disagreements separately.

Unique whitespace-only citation alignment stores the exact source substring, original model quote, and alignment method. Changed tokens and punctuation remain invalid. Response schemas enumerate valid source and requirement IDs.

Live Northstar Cloud SOC 2 reassessment saved as aa914155-7493-4a79-867e-778201b9ce44: 12 applicable; 8 Partial, 4 Absent, 0 Present. It flagged optional MFA, shared administrator accounts, a ten-day revocation window, and absent service-account controls. Incident lifecycle, recovery planning, and personnel awareness were excluded. Earlier validation failures remain as failed records; no fabricated findings were saved.

Tests cover policy types, ambiguity, exclusion mappings, full mode, criterion selection, whitespace citation alignment, original predictions, applicability evaluation, HTTP persistence and JSON export. Browser visual QA remains pending.

## Evidence resilience

Extraction creates bounded 1,600-character source chunks with stable IDs and original offsets. Gemini can cite the chunk ID without generating quoted text. Backend citations resolve from the original extracted document; supplied quotes must match exactly or by unique whitespace-only alignment, with the original quote and alignment retained.

Each applicable requirement is verified independently and retried at most once using the original chunks and a single-requirement prompt. Failed retries retain raw responses, error reasons, attempt counts, response provenance and prompt hashes. Their storage classification is Not Assessed, with a separate evidenceVerification.failed outcome displayed as Evidence Verification Failed; they are never converted to Absent. Other verified findings persist. Migration 005 allows partial processing status. Streaming, history, progress counts, print reports and JSON preserve these outcomes. Failed verification is excluded from classification metrics and exported separately. Human confirmation of an invalid automated finding is blocked; explicit analyst override or uncertainty remains available.

Live Northstar resilience assessment b8d04912-2779-418d-97ba-9ee90dd52a21: deliberately corrupted one initial quote for PSA-SOC-001, retried once successfully, saved 12/12 applicable findings. All 11 stored evidence quotations matched original extracted source offsets. Metadata explicitly labels this as a fault-injection validation run.

Final automated validation: 34 passed, 1 skipped. Includes failed/recovered retries, peer retention, exact stored evidence, stable chunks, evaluation exclusion, persisted partial assessments and partial-result streaming. Browser visual QA remains pending.

## Compact assessment review UI

Requirement title, ID and classification lead the detail panel. Exact cited excerpts appear by default with optional surrounding source context. Technical metadata, source offsets, original predictions, retry information and notes are retained in collapsed disclosures. The header and external form submit footer remain visible around the scrolling panel body. A single Save Review action selects acceptance, explicit override, or uncertainty; override reasons appear only for changed classifications. Drafts survive excerpt navigation and rerenders, with discard protection on close, finding changes and navigation plus before-unload protection.

Dashboard scope and attention summaries are compact; review counts update after decisions. The method is shown without model identifiers; the disclaimer is reduced to one sentence. New Gemini explanations are requested in one or two concise sentences without dropping material findings. Existing stored explanations and all research data remain unchanged.

DOM tests cover source-only default evidence, collapsed context/metadata/notes, conditional override fields, save payload, unsaved changes and required reasons. Existing database tests cover review persistence and exports. Browser visual/device QA was unavailable because the browser access host was disconnected; responsive CSS is implemented but not visually verified in this run.

## Saved validation and accuracy testing

Research Evaluation now creates and reloads immutable AI/keyword comparison snapshots. Each keyword assessment uses the original document ID, frozen requirement definitions, checklist version and scope from the chosen Gemini run. No additional Gemini request is generated by comparison creation. Each independent baseline and comparison is persisted. Migration 006 adds append-only evaluation_runs with row-level security.

Existing Analyst Review supplies manual expert labels per requirement. Confirmed/overridden classifications are kept separate from automated status and original model predictions. Pending, uncertain, follow-up, out-of-scope and failed verification cases are excluded with counts. Later analyst changes require a new evaluation snapshot; they never rewrite prior evaluations.

Comparison rows include AI, raw model prediction, keyword, expert label, agreement and both methods' source excerpts with page/section/offset locations. Reports include model/prompt provenance, checklist fingerprint and scope. Metrics include a three-class confusion matrix, per-class precision/recall/F1, fixed-three-class macro averages and support-weighted averages. Zero-denominator class metrics use zero when there is scored data; when no cases are scored all precision/recall/F1 values are null. The calculation convention and metrics version are retained.

The initial Northstar saved Gemini run was compared against a newly executed keyword baseline. It contains 12 unreviewed applicable requirements and 8 out-of-scope requirements: zero scored cases and no claimed accuracy. No ground-truth labels were created for the user's policy.

Tests cover numerical aggregates, unreviewed/uncertain exclusion, original prediction preservation, persisted expert overrides, immutable comparison reloads, baseline provenance, later review changes and append-only protection. Full suite: 39 passed, 1 skipped. UI layout was preserved; browser visual QA remains unavailable in this session.

## Multi-document research benchmarks

Migration 007 adds named benchmark datasets, append-only document memberships, append-only independent expert/adjudicator labels, and immutable snapshots. Different policies, frameworks and checklist versions retain per-document source comparison provenance. Duplicate extracted document content is rejected to avoid overweighting repeated uploads.

Two assigned, separately entered reviewer identifiers are required; labels are never prefilled from AI or imported from prior single-review labels. Disagreements require a distinct adjudicator and rationale. Adjudication records the exact two reviewer label IDs; subsequent reviewer changes invalidate stale adjudication. Reviewer identities are self-reported aliases, not authenticated identities.

Each snapshot freezes both methods' predictions, original model predictions, legacy review values, separate two-reviewer decisions, exact evidence references, requirement criteria/definitions and provenance. Both methods use the same eligible document-requirement intersection. Out-of-scope, missing reviewers, uncertainty, unresolved disagreement, failed verification and invalid predictions are excluded with explicit counts. Scored class distributions, sample sizes, per-document/aggregate confusion matrices, per-class/macro/weighted metrics and error evidence are available. Aggregates pool heterogeneous document-requirement pairs; each document's category/checklist remains visible.

Research Evaluation now supports dataset creation, adding existing saved comparisons, manual reviewer/adjudicator entry, original source text review, immutable snapshot creation/reload, and JSON/CSV downloads. CSV includes predictions, expert decisions, evidence, provenance, requirement definitions and document/aggregate metrics. Existing single-document functionality remains intact.

Live dataset f0f01d54-21fa-4215-8f0a-643f45fe8c23 contains distinct stored Northstar Access Control and Information Security policies. The Information Security document was assessed against both selected frameworks; its 16 applicable findings verified successfully. The benchmark contains 60 pairs, 28 unreviewed applicable pairs, and 32 exclusions by scope. No two-expert labels were generated, so performance remains null. JSON reload matched exactly; CSV returned data and results; 82 source evidence sections matched extracted source text. Reviewer slots are explicitly unassigned aliases.

Validation: 42 automated tests passed, 1 skipped; benchmark-specific tests also passed after source-definition enrichment. Coverage includes aggregation across heterogeneous documents, reviewer disagreement, adjudication staleness, eligibility intersection, counts, immutable reload, duplicate membership, CSV and database integrity. Browser visual QA remains unavailable.
