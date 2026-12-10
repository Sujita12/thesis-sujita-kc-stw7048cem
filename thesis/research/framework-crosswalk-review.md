# Pilot framework crosswalk review

Comparison of the 32 original policy-evidence questions with ISO/IEC 27001:2022 Table A.1 and the AICPA 2017 Trust Services Criteria with revised 2022 points of focus. The references indicate relevant evidence for part of a control or criterion. Applicability and implementation require separate evidence. Keep the original pilot files intact.

ISO confirms the edition at https://www.iso.org/standard/27001. Table A.1 text was read in a public reproduction at https://citationregulator.vofoxsolutions.com/iso/71. AICPA confirms the edition at https://www.aicpa-cima.com/resources/download/2017-trust-services-criteria-with-revised-points-of-focus-2022. The document text was read in a public reproduction at https://pdfcoffee.com/2017-trust-services-criteria-with-revised-points-of-focus-2022-pdf-free.html. Treat this as a desk review and confirm revised references before formal use.

| Check | ISO finding | AICPA finding |
|---|---|---|
| AC01 | A.5.16 covers identity management. Sequencing is a study check. | CC6.2 directly supports registration before credential issuance for managed users. |
| AC02 | A.5.18 covers access provisioning. | CC6.2 supports authorization before access; owner or custodian authorization is elaborated in the points of focus. |
| AC03 | A.8.2 addresses privileged access rights. | CC6.3 supports role-based access and least privilege. |
| AC04 | A.5.18 covers review. | CC6.3 covers review of roles and rules in its points of focus. Naming the reviewer is a study check. |
| AC05 | A.5.18 covers removal. | CC6.2 covers removal of managed credentials when authorization ends. |
| AC06 | A.8.5 covers secure authentication. | CC6.1 is relevant to authentication. The privileged-account second-factor test is narrower. |
| IS01 | A.5.1 covers policies and planned review. | CC5.3 relates to policies and procedures. Ownership and a stated interval are study checks. |
| IS02 | A.5.2 covers security roles and responsibilities. | CC1.3 addresses organizational structures, authority and responsibilities. One assignment is narrow evidence for either reference. |
| IS03 | Consider clauses 6.1.2 and 6.1.3 separately for documented assessment and treatment. They belong to the main body. | CC3.2 supports identifying and analyzing risks. Consider CC9.1 for mitigation. |
| IS04 | A.8.16 covers monitoring. | CC7.2 covers anomaly monitoring. Who and when are study details. |
| IS05 | A.6.3 covers awareness and training. | CC2.2 supports internal communication. Consider CC1.4 for training and competence. Onboarding timing is a study detail. |
| IR01 | A.6.8 directly supports personnel event reporting. | Prefer CC7.4 as a reporting reference or tag CC7.3 as indirect. CC7.3 centers on event evaluation. |
| IR02 | A.5.25 covers assessment. Add A.5.24 for roles and responsibilities. | CC7.3 supports event evaluation. Naming the triage role is a study detail. |
| IR03 | A.5.26 covers response. Add A.5.24 for authority and roles. | CC7.4 supports containment within incident response. |
| IR04 | A.5.26 relates to response. Customer-data escalation is a narrower trigger. | CC7.4 supports incident communication. Distinguish internal escalation from external notification. |
| IR05 | A.5.27 is the appropriate lessons-learned reference. | CC7.5 relates to recovery and improving response and recovery from lessons learned. A formal review is study evidence. |
| AU01 | A.5.10 supports acceptable-use rules. | Leave unmapped pending a defined SOC 2 scope. |
| AU02 | A.5.14 supports information transfer rules. | CC6.7 supports restricting authorized movement and protecting information during transfer. |
| AU03 | A.8.19 covers installing software on operational systems. | CC8.1 is relevant when installation is a managed system change. |
| DP01 | A.5.12 covers classification. A.5.14 is relevant to the sharing step. | C1.1 supports identifying confidential information. Before sharing is a study condition. |
| DP02 | A.8.24 covers cryptography. | CC6.1 points of focus include risk-appropriate encryption. |
| DP03 | A.8.24 covers cryptography. A.5.14 also relates to transfer. | CC6.7 supports transit protection, including risk-appropriate encryption. |
| DP04 | A.8.10 covers deletion when information is no longer needed. | C1.2 supports confidential-information disposal at retention expiry in its points of focus. |
| BC01 | A.5.30 supports ICT continuity readiness. | Add or prefer CC7.5 for recovery objectives. A1.2 is supporting context for recovery infrastructure. |
| BC02 | Prefer A.5.30 for ICT continuity operations. A.5.29 applies when the check assesses security during disruption. | Consider CC7.5 for recovery processes. A1.2 supports backup, redundancy and recovery infrastructure. |
| BC03 | A.5.30 supports ICT continuity testing. | A1.3 supports recovery testing. Explicit recording is a study condition. |
| DR01 | A.8.13 covers backup. The frequency is a study detail. | A1.2 supports backup processes. An explicit cadence is a study detail. |
| DR02 | A.5.30 supports ICT recovery planning. | Prefer CC7.5 for recovery objectives. A1.2 is supporting infrastructure context. |
| DR03 | A.8.13 supports regular backup testing. Evidence retention is a separate study element. | A1.3 supports periodic backup integrity testing. Explicit evidence retention is a study element. |
| VR01 | A.5.19 supports managing supplier security risk. Pre-approval sequencing narrows the check. | CC9.2 supports vendor risk assessment. |
| VR02 | A.5.20 supports security terms in supplier agreements. | CC9.2 supports vendor requirements and communication. Verify the contract notification wording as a study criterion. |
| VR03 | A.5.22 supports ongoing supplier monitoring and review. | CC9.2 supports periodic vendor risk assessment. High-risk scope narrows the check. |

A1 references apply when Availability is in scope. C1 references apply when Confidentiality is in scope. Freeze those decisions before annotating or running either engine. For IS02, label one assigned responsibility Present only after rewriting the question to ask explicitly for at least one role and one concrete security responsibility.
