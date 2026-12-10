# PolicyLens Analyst Review Workspace Progress Report

5 December 2026

## Project enhancement

PolicyLens now has a dedicated workspace for reviewing policy assessment findings. The redesign brings finding navigation, criterion judgments and policy evidence into one workspace. Analysts can move between findings, assess several criteria, and save a complete review without returning to assessment results or submitting each criterion separately. At narrower widths, panel controls make all three regions available within one screen.

The source panel loads the integrity-checked original file when available and uses the saved extraction for document search, context and citation highlights. Analysts can select an exact passage and attach it to a criterion. When an assessment has no saved criterion definitions, a passage can be attached to the finding. The assessor still decides whether a passage supports or contradicts a criterion. A matching offset establishes where text occurs in the policy.

## Classification and review data

The browser and server share the existing criterion aggregation rules. A justified override can replace the suggested classification in the operational review. The system derives reviewer attribution from the authenticated session. Migration 012 adds append-only PostgreSQL review revisions under forced organization row-level security. Drafts, final decisions, criterion judgments and manual references save together. The transaction also records the audit event and updates linked coverage when finalized. A revision check protects against concurrent overwrites.

The results screen and exports distinguish automated results, review progress and final analyst coverage. The report uses in-scope findings as the denominator and shows verification failures separately from Insufficient Evidence. A failed current assessment retains its provenance and presents a manual review path. Earlier records with missing criterion payloads remain readable and retain their historical judgments. The previous expert labels and benchmark annotations remain research data, and the operational analyst workflow writes to its own history.

## Verification

The Node test suite executed 56 tests. Fifty-five passed and the standalone PostgreSQL test skipped because no dedicated test database URL was configured. Regression coverage includes draft and final persistence, rationale validation, reviewer attribution, duplicate revision conflicts, incorrect source offsets, report counts, exports, organization isolation and benchmark separation.

A Chrome run with a synthetic policy and mocked Gemini responses checked the desktop layout at 1440 × 960 and the mobile layout at 390 × 844. It exercised keyboard entry to the review workspace, panel switching, search highlighting, the original-document viewer, draft reload, Save and next, and print summary generation. The configured Neon database accepted migration 012.

## Current limitations

Manual citations require selectable extracted text. Scanned pages still require OCR before they can support offset-based citation selection. Inline original PDF display depends on the browser, and the workspace keeps the authenticated link to the original file available. Where a historical record lacks applicability decisions, the results describe that scope as legacy. The browser verification used synthetic text and mocked provider responses. It did not measure analyst productivity, model accuracy or assistive-technology conformance.

## Demonstration figures

- [Assessment results](screenshots/assessment-results.png)
- [Desktop analyst workspace](screenshots/analyst-review-desktop.png)
- [Mobile analyst workspace](screenshots/analyst-review-mobile.png)
- [Mobile source viewer](screenshots/analyst-source-mobile.png)

## Workflow usability refinement

The refinement prepopulates verified criterion suggestions while requiring explicit confirmation. Analysts can accept the eligible suggestions together and focus their judgment on failed, conflicting or unsupported evidence. The final selector follows the rubric suggestion by default and retains deliberate overrides with justification. The completion checks apply in the browser and on the server. Open decisions can still be saved as drafts.

A single selectable source viewer replaces the duplicated source text. It highlights verified citations and search matches, expands surrounding context and attaches exact ranges to the active criterion. The browser submits source coordinates. The server derives the excerpt from the stored policy. A more compact table exposes judgments, references and contextual justification. Verification failures are prioritized in finding navigation. The persistent action bar shows readiness, unsaved changes and overall completion.

The Northstar Information Security Policy regression used an isolated copy of the existing demonstration assessment and the five Access Governance judgments supplied for the demonstration. Chrome verified that Partially Present appears as the preselected final decision, Present requires justification, selected text attaches to the approval criterion, draft reload preserves the evidence, and Save and next progresses to the next finding. The JSON export retained the original verification failure and reported one finalized finding. The source policy and demonstration judgments were used for workflow testing. The judgments were not added as independent research labels.

The refined test suite executed 57 tests. Fifty-six passed, and the standalone PostgreSQL test skipped because no dedicated test database URL was configured. Desktop and mobile checks ran in Chrome. The workflow used the original Northstar PDF bytes and saved extraction. This regression measures software behavior rather than analyst speed or judgment accuracy. Manual citation selection still requires an extractable text layer.

- [Northstar review before refinement](screenshots/northstar-review-before.png)
- [Northstar review after refinement](screenshots/northstar-review-after.png)
- [Northstar mobile source viewer](screenshots/northstar-review-mobile.png)
