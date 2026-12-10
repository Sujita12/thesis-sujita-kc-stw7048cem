# PolicyLens v2 reviewer comparison

Matched the ZIP submission and the NEW CSV submission by document ID and check ID. Both contain the same 64 cases, all applicable. Exact agreement is 59/64 (92.1875%). All five disagreements are Present in the ZIP and Partial in the NEW CSV. Preserve both submissions as received.

| Submission | Present | Partial | Insufficient Evidence | Absent | Uncertain | Section IDs | Section-check judgments | Out-of-scope sections |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| ZIP | 25 | 7 | 30 | 2 | 0 | 48 | 51 | 5 |
| NEW CSV | 20 | 12 | 30 | 2 | 0 | 48 | 58 | 3 |

The ZIP reviewer disclosed Claude-drafted initial judgments and subsequent review. The NEW CSV reviewer disclosed AI assistance with assessment, evidence extraction, classification and rationales. The researcher subsequently confirmed that the second reviewer also reviewed the judgments. The AI tool for the second submission was unspecified. Agreement is descriptive for these AI-assisted submissions. Independent human agreement remains unmeasured.

| Case | Source evidence and proposed rubric clarification |
|---|---|
| PL-01 / AC04 | Managers review production access quarterly. Define the required access scope before review. If the check covers all in-scope access, production-only coverage is Partial where additional access is in scope. |
| PL-09 / DP02 | The same paragraph requires encryption at rest and in transit, with written Security approval for exceptions. Define whether approval alone suffices or whether eligibility, documentation and expiry must also be specified. |
| PL-09 / DP03 | Apply the same exception rule to transit and storage because both appear in the same sentence and share the same exception clause. |
| PL-15 / VR02 | The contract rule covers sensitive-data vendors and breach notification. Define which vendors must be covered and whether the check requires reports of incidents beyond breaches. |
| PL-15 / VR03 | Annual reassessment covers high-risk suppliers, while the reassessment paragraph leaves its security subject unstated. Require an explicit security scope or an unambiguous link to a defined security review process. |

These are proposed clarifications for a future rubric revision. The [adjudication sheet](v2-adjudication-sheet.md) records three Partial decisions and two Uncertain cases under the original v2 rubric. The researcher confirmed human review.

## Thesis results and discussion

PolicyLens v2 was evaluated on 64 applicable policy–check pairs across 16 policy documents using a 32-check pilot checklist. Two AI-assisted review submissions agreed on 59 of 64 labels (92.2%). After human review of the adjudication, three disagreements were scored as Partial. Two remained Uncertain because the rubric did not specify how to treat approval-controlled encryption exceptions. Both engines had predictions for every scorable pair, leaving 62 paired cases in the primary analysis.

Present was treated as the positive class for full documented policy coverage. The keyword baseline identified 9 of the 20 Present cases and predicted Present 13 times. Gemini identified 18 of the 20 Present cases and predicted Present 25 times.

| Engine | Present precision | Present recall | Four-class accuracy |
|---|---:|---:|---:|
| Keyword baseline | 69.2% (9/13) | 45.0% (9/20) | 35.5% (22/62) |
| Gemini 3.1 Flash-Lite | 72.0% (18/25) | 90.0% (18/20) | 75.8% (47/62) |

Gemini exceeded the pilot target of greater than 70% for both Present precision and recall. On the 59 cases where the original submissions agreed, Gemini achieved 81.8% precision and 90.0% recall. The inclusion of the three adjudicated Partial cases lowered precision to 72.0% because Gemini labeled all three Present. Those cases illustrate different ways a policy can provide partial coverage. Production access reviews established a narrower scope than the access review check, breach notification covered only vendors handling sensitive data, and annual reassessment of high-risk suppliers left its security scope implicit. The keyword baseline also frequently assigned Partial to cases labeled Insufficient Evidence (23 of 30).

The pilot estimates performance on the evaluated documents and checks. The reference incorporated AI-assisted judgments with human review, so the 92.2% agreement measures agreement between those submissions. Independent human agreement and performance on the proposed 80–100-item taxonomy remain unmeasured. [Benchmark results](v2-engine-results.json)

