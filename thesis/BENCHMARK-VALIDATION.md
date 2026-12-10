# PolicyLens benchmark integrity validation

Validated snapshot: 04ffd949-6f69-402e-b54e-92609caeaaea. No production annotations were created or changed. No immutable snapshots were rewritten.

## Count reconciliation

| Document / framework | Candidate pairs | In scope | Out of scope |
|---|---:|---:|---:|
| Northstar Cloud Access Control / SOC 2 | 20 | 12 | 8 |
| Northstar Information Security / ISO 27001 | 20 | 8 | 12 |
| Northstar Information Security / SOC 2 | 20 | 8 | 12 |
| Total | 60 | 28 | 32 |

A candidate pair is one document and one framework-specific internal requirement ID, with both automated predictions retained. Candidate pairs include exclusions for auditability. Access Control uses 12 granular access items while excluding 8 broad items. Information Security uses 8 broad items per framework while excluding 12 access-specific items per framework. The two frameworks have distinct requirement identifiers; their rows are distinct evaluation units, not duplicate rows. They are correlated observations from one policy, not independent documents.

There are 60 unique document/requirement keys and two distinct extracted-text hashes. Duplicate document content is rejected at dataset membership creation; duplicate keys now also fail snapshot construction. The 28 in-scope pairs have no two-reviewer annotations. Thus 28 await expert labels, 32 are excluded by scope, and zero are scored. A completed two-reviewer round requires 56 initial annotations, not 60 or 120. Live precision, recall and F1 remain null.

## Passed checks

- Expert labels remain separate from automated and original model predictions. Legacy single-review labels do not become two-expert ground truth.
- Agreement between two explicitly submitted resolved labels finalizes ground truth. Disagreement remains unscored until a distinct adjudicator supplies a decision and rationale. Adjudication is bound to the exact reviewer label IDs; revisions invalidate stale adjudication.
- Both methods use one identical eligible-pair intersection. Scope exclusions, unreviewed, uncertain, unresolved disagreement, invalid predictions and verification failures are excluded before scoring. Unknown/non-final ground-truth states now also fail closed.
- Hand-calculated reference matrices, per-class denominators, macro/weighted F1, exclusive exclusion counts, distribution totals and sample totals pass tests. Zero scored cases produce null accuracy metrics.
- Saved annotations reload unchanged. Corrections append records; old records remain immutable. Saved benchmark snapshots reload identically. The live snapshot content hash was unchanged after the audit.
- Full regression suite: 44 passed, 1 skipped (standalone external PostgreSQL test). Isolated PostgreSQL/PGlite HTTP and persistence tests passed.

## Failures found and corrected

1. The annotation page originally fetched full predictions, AI-selected evidence and all peer labels. Its default dataset API now returns only source policy text, requirement definitions and applicability. The annotation UI no longer fetches the unblinded assessment or shows AI-selected evidence. Own-label retrieval returns only the claimed reviewer's labels. Results require an explicit unblinding confirmation in the UI.
2. Repeated submissions originally appended silently and superseded the prior effective label. The API now rejects duplicates and accidental revisions. Corrections require the latest record ID and an explicit correction reason. Stale correction targets are rejected while the dataset row lock serializes concurrent writes.
3. Defensive checks now reject non-final ground truth and duplicate pair keys. An edge case in disagreement counting with an empty reviewer list was found by the reference test and corrected.

One old regression initially failed because it expected silent superseding; it was updated to exercise explicit correction and stale-write rejection. The first expanded mathematical test exposed the empty-review-list edge case. Neither failure remains. A live database read encountered one transient ECONNRESET; the retry succeeded.

## Unresolved risks and limitations

Reviewer identities are self-reported, not authenticated. Anyone with access can claim either reviewer identity or deliberately open unblinded result endpoints/other evaluation views. Therefore reviewer independence and technical blinding cannot be guaranteed. The source-only workflow reduces accidental exposure; it does not provide access-control enforcement. Existing snapshots and legacy views intentionally remain available. No authentication or major feature redesign was added.

The fixed-three-class macro convention assigns zero to undefined class denominators when there are scored observations; all metrics are null when there are none. Pooled metrics are over document/requirement pairs, not independent policy documents; frameworks and related requirements can be correlated. Expert-label correctness and inter-reviewer independence still require a documented human protocol. Browser visual QA was not available; backend and regression tests do not establish real-world reviewer behavior.

## Next manual action

Allocate the existing reviewer slots to two distinct experts using an external identity/protocol log. Have each independently review the 28 applicable requirements from source policy text, without opening automated results or peer annotations beforehand. Collect 56 explicit initial labels, adjudicate all disagreements with a separate adjudicator, then save a new immutable benchmark snapshot and inspect its exclusion counts before reporting accuracy. Restart the server and refresh the app to activate the integrity fixes.
