# Simulated AI pilot reviews

One AI assistant applied two interpretations to the 64 document–question pairs in the 16-policy simulated corpus. Pass A required explicit coverage of each material part of a question. Pass B allowed a clear contextual equivalent and interpreted time-limited negative evidence narrowly. Both judgments used the same policy text and 32 pilot questions. The passes share an author and are correlated. They are simulated judgments for testing the evaluation workflow.

The passes matched on 61 of 64 pairs (95.3% descriptive agreement). This figure describes the two interpretations only. It is neither independent inter-rater reliability nor model accuracy. Keep the three disputed pairs unresolved in any scoring dry run that uses exact agreement. Section IDs identify supporting or relevant context. An empty section field indicates that the reviewer found no specific passage to cite. These are whole-document judgments with section references, so they do not count as independent section-level annotations.

The disputed items were PL-02/AC01 (identity verification at enrollment), PL-08/AU03 (asking before installation versus receiving approval), and PL-12/BC03 (a year without scheduled exercises versus an explicit denial of a standing requirement). These are useful cases for refining question wording before freezing the rubric.

The review file is separate from the blank human reviewer packet and the app database. These pilot questions differ from the app's current requirement IDs. No keyword or Gemini predictions were generated, and this exercise yields no precision, recall, F1, or confusion matrix for either engine.

## Scoring dry run

From the project directory, use `node scripts/score-ai-pilot.js` to emit the prediction template. Save it as UTF-8 JSON. Fill keyword and gemini with exact classification labels from matched engine runs. Use null for unavailable results. Run `node scripts/score-ai-pilot.js predictions.json` to calculate matrices, per-class and aggregate scores, and row-level differences. The same intersection is used for both engines and the three reference disagreements are excluded. Macro and weighted averages omit undefined class metrics and an entirely unscored dataset returns null metrics. The workflow is separate from the application database and requires predictions against the same pilot question IDs. Fixture predictions used to verify the arithmetic are not reportable results.
