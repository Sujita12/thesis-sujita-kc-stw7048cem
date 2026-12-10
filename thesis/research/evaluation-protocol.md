# PolicyLens evaluation protocol

## Corpus and framework scope

Run `node scripts/build-research-corpus.js research/reviewer-packet` to produce 16 simulated TXT policies from eight categories, a manifest of 48 sections, and an empty reviewer sheet. Use a new destination directory for each build. The manifest uses UTF-16 offsets into the emitted TXT files and SHA-256 hashes of the emitted bytes. Generate matching text-based PDFs if testing format effects and verify that extracted content is equivalent before pairing results. Treat form variants as repeated measures of the same policy. This initial corpus consists of short simulated documents and cannot support claims about long or real-world policies by itself.

Before annotation, freeze a reviewed mapping of eligible ISO 27001 Annex A and SOC 2 Trust Services Criteria references to original requirement descriptions and decision criteria. Record framework edition, source reference, requirement ID, applicability conditions and mapping reviewer. The app's illustrative rubric can support an initial prototype study. Claims about the proposal's 80–100-item taxonomy require a separately verified mapping.

## Independent annotation

Give each expert a separate copy of the reviewer sheet and the frozen mapping. Keep model output and peer labels out of the review material. For each assigned section, record applicable requirement IDs, classification, exact evidence quote where available, and a rationale. Use Present for full support, Partial for incomplete support, Absent for explicit negative evidence, and Insufficient Evidence for silence or ambiguity. Record scope decisions separately. Use Uncertain when the reviewer cannot make a defensible judgment. Have reviewers count distinct sections completed as well as section–requirement and document–requirement pairs.

For the app's paired engine benchmark, have the experts independently classify each applicable requirement against the whole document and cite relevant section IDs. Agreement on a resolved classification establishes ground truth. A separate adjudicator records a rationale for disagreements. Preserve initial annotations and corrections. Report unresolved disagreements, uncertainty, verification failures and scope exclusions separately. Apply the same eligible cases to both engines.

## Analysis and reporting

Freeze the corpus, rubric, prompt, model, evaluation rules and comparison snapshot. Report pre-adjudication agreement and reviewer counts, both confusion matrices, class support, per-class precision, recall and F1, and macro and weighted summaries. Report results for the Present class and state the primary averaging convention for the greater-than-70-percent target before inspecting scores. Use finalized ground truth only and report unavailable metrics when the denominator is zero. Compare TXT and PDF on identical text, and record lengths and writing styles for subgroup reporting. Keep repeated format variants grouped by source document. Keep the scripted validator benchmark separate from model performance.

For qualitative analysis, inspect sample errors against the original sections and record causes, such as scope mismatch, paraphrase, conflicting evidence or extraction differences. Ask domain experts to independently rate whether report findings are understandable, traceable and actionable, and record examples and limitations. Report the unresolved taxonomy, benchmark and usability items in the dissertation until evidence is available.
