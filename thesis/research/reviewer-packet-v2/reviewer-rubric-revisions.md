# Draft rubric for the next review round

Freeze the checklist, applicability rules and framework mapping before distributing the formal packet. Preserve the original pilot files.

## Decision rules

- Present: direct support for every required element across the applicable scope. Declarative policy language can establish a requirement.
- Partial: direct support for at least one required element or a clearly identified subset of the required scope.
- Absent: explicit negative evidence across the applicable scope.
- Insufficient Evidence: silence, vague wording or a related practice that supports none of the required elements.
- Uncertain: the reviewer cannot resolve a material interpretation or applicability issue. Record the reason and cite conflicting passages where applicable.

Combine evidence across sections. Record which scopes an exception covers. Where a policy requires a practice in one applicable scope and excludes it in another, use Partial.

## Pilot disagreement rules

| Check | Required evidence |
|---|---|
| AC01 | Identity registration before credential issuance. Employee verification counts toward registration when linked to creation or activation of the identity record. Registration with unspecified issuance timing is Partial. |
| AC03 | A job-duty restriction that specifically applies to elevated permissions. A separate privileged identity alone leaves this unsupported. |
| AC05 | Removal whenever authorization ends. Departure-only coverage is Partial where role changes or expirations also apply. |
| AC06 | An additional independent authentication factor for privileged accounts. An explicitly required MFA setup can qualify. Naming a hardware key alone does not establish another factor. |
| IS02 | At least one identifiable role with a concrete security responsibility. Name the required roles in the check if broader coverage is intended. |
| IR02 | A required triage step and a responsible role. Required triage without an assigned role is Partial. An incidental reference to triage is Insufficient Evidence. |
| AU01 | An explicit rule defining allowed work-account use. Authorized duties can qualify. A device or app restriction alone leaves allowed uses unspecified. |
| DP04 | Required disposal linked to the end of authorized retention. A storage end date alone is Insufficient Evidence. Disposal with unspecified timing is Partial. |
| BC01 | Identification of critical services and their restoration needs. A dependency list alone is Insufficient Evidence. Link the restoration need to the relevant service. |
| DR03 | Recurring restore testing and retention of evidence from those tests. One required element is Partial. Post-recovery validation alone leaves both elements unsupported. |

Also clarify AU03 and BC03. For AU03, requiring a request for approval is Partial if the policy leaves obtaining approval before installation unstated. For BC03, require both testing and recording results. One established element is Partial. A year with no exercise scheduled is Insufficient Evidence about a standing testing obligation.

## Response fields

- Section form: document ID, section ID, check ID, applicability, classification, exact quote and rationale. For a section with no applicable check, record the section ID and an out-of-scope rationale.
- Whole-policy form: document ID, check ID, applicability, classification, cited section IDs, exact quotations and rationale. Include every applicable whole-policy check, including cases where the text is silent.

Give both reviewers separate blank copies of the same forms and ask for fresh initial judgments without AI-generated labels. Preserve the initial submissions and send unresolved disagreements to a separate adjudicator. Use the same frozen checks for both engines.
 
## Verification against the proposal and framework sources

The research proposal in Downloads/thesis.pdf, page 3, sets a target of both precision and recall greater than 70% against a human-annotated benchmark. Page 5 describes a taxonomy of approximately 80–100 items. The proposal excerpt does not specify averaging or how the four labels map to the coverage-detection task. Proposed primary reporting uses Present as the positive class for full documented coverage, with both metrics reported separately and all four classes reported in a secondary analysis. Confirm this operational definition before scoring.

The 32 pilot checks cover selected written policy evidence. IS02 can retain the single-assignment rule as a pilot decision if its wording explicitly asks for at least one role and one concrete security responsibility. Full framework coverage requires separately defined roles and scope. All framework references remain provisional pending row-by-row comparison with the published control and criterion text. In particular, confirm whether IR01 needs a staff-reporting reference distinct from incident evaluation, and whether IR05 needs a lessons-learned reference distinct from recovery.

Sources: https://www.iso.org/standard/27001 and https://www.iso.org/standard/75652.html, plus https://www.aicpa-cima.com/resources/download/2017-trust-services-criteria-with-revised-points-of-focus-2022. Public pages confirmed the editions, but the full control and criterion text was unavailable through the retrieved pages.

## Revised checklist file

Use policy-checks-v2-draft.csv with this rubric. It preserves the 32 check IDs and updates the incident reporting, incident roles, continuity and recovery references from the desk review. BC02 now explicitly covers ICT-dependent operations. IS02 now explicitly asks for at least one role and one assigned security responsibility. A1 references apply only when Availability is in scope. C1 references apply only when Confidentiality is in scope. CC7.4 is a related incident-communication reference for IR01. The check specifically assesses a staff reporting route. BC03 and DR03 keep their documentation requirements as study-specific evidence rules.

The original pilot packet is the source for interpreting completed pilot submissions. This new version is a candidate for a fresh evaluation on the 32-check subset. Both engines and the reviewer materials must use this same version before formal scoring.
