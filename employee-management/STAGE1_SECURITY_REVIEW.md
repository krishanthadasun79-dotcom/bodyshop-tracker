# Stage 1 — Architecture, security and data-protection review

**Review baseline**
- Bodyshop Tracker branch: `employee-management-development`
- Tracker commit inspected: `c18dceaf59cb4e48bc2b3d4d96c10e49b34df91e`
- Front Office branch: `employee-management-development`
- Front Office commit inspected: `07b71f9ae76b6f8552936f9987e91893a80cb076`

This review is development-only. It does not deploy rules, change live Firestore data, change Hosting configuration, or modify production branches.

## Confirmed preservation boundaries

1. `privateTracker/ownerData` remains the existing Tracker source for roster, worker capacities, approved leave and OFF dates.
2. Employee Management uses separate additive collections and does not require reshaping the owner document.
3. Front Office quality reporting is limited to reporting fields on pending issues; management-only responsibility and score approval remain separate.
4. Existing employee identity aliases are represented in the profile model. No profile should be created from a role-name alias without reconciliation.
5. Profile photos are stored separately from profile documents and are compressed client-side; no Firebase Storage dependency is introduced.
6. Existing Tracker and Front Office booking collections are outside the new Employee Management write paths.

## Security-rule review findings

The current development rules are deny-by-default for collections not explicitly matched. Existing `privateTracker` access remains owner-only. The new quality issue rule permits Front Desk reads and narrowly scoped create/update operations, while the management collections are owner-only. Audit documents are append-only.

The following hardening items must be resolved before treating the rules as production-ready:

### S1 — Approved monthly cycle updates need field-level immutability

The current `employeeMonthlyCycles` update rule checks allowed status transitions, but does not restrict which other fields may change during the transition. In particular, an Approved → Published update must not be able to alter the approved calculation snapshots, weights, approval identity or revision history.

**Required correction:** constrain each transition using `diff().affectedKeys()`; allow only publication metadata on Approved → Published. Keep approval snapshots immutable.

### S2 — Monthly performance creation needs cycle-state protection

The current `employeeMonthlyPerformance` create rule requires owner authorization and an audit entry, but does not check whether the target performance month is already Approved or Published.

**Required correction:** require the month to be editable for ordinary performance creation. Any post-approval correction must use the separate correction/revision workflow and append a new immutable revision without rewriting the approved record.

### S3 — Score-correction updates need explicit state-transition validation

The current correction update rule checks that the existing status is Pending management approval, but does not constrain the new status or the fields that may change.

**Required correction:** define the allowed approval/rejection transition and restrict changed fields to the correction review result, reviewer, review timestamp, mandatory remarks and audit reference. Preserve original request facts.

### S4 — Employee-number index lifecycle needs stronger consistency checks

The current index rule allows owner create/update/delete without requiring the corresponding profile transaction or audit linkage. The profile page uses a transaction, but the rules should also prevent accidental orphaning or reassignment.

**Required correction:** validate the index document ID against the normalized employee number and require the matching profile/index relationship with `getAfter()`. Number changes must atomically reserve the new number and release the old number. Do not delete employee profiles or reuse internal IDs.

### S5 — Award creation must enforce approval and publication semantics

The award rule is owner-only and audit-linked, but does not itself validate that the referenced monthly cycle is Approved or Published, or that the award's source performance is an approved snapshot.

**Required correction:** validate award source references and cycle state in rules. Public wall rendering must continue to select only Published awards. Do not add an automatic tie-break rule.

### S6 — Audit linkage should validate the audit event's intent

The shared audit helper currently verifies the audit document's target collection, target ID and actor. It does not validate that the action is appropriate for the operation or that the audit before/after payload corresponds to the changed record.

**Required correction:** use operation-specific audit validation where practical, including allowed action names and required before/after metadata. Keep Front Desk audit actions limited to quality issue create/edit events.

## Hosting configuration note

The Tracker development branch has `firebase.json` configured with `public` as the Hosting directory. The tracked GitHub Actions deployment workflow creates `public/` at build time and copies the root application entry points and wall page into it before deploying. Therefore, the configured CI deployment path is internally consistent. A direct local Firebase CLI deployment from a fresh checkout may still require running the same preparation step first; do not change Hosting configuration to address that local workflow. No Hosting configuration has been changed.

The Front Office development branch uses `public/` and its application entry point is `public/index.html`; its current Hosting layout is internally consistent.

## Validation still required before Stage 1 can be closed

- Execute the existing Node test suite in a reproducible environment and record the exact result.
- Add Firestore Emulator rule tests for owner, each Front Desk UID, unauthenticated users and wall/read-only access.
- Test rejected attempts to modify Approved/Published snapshots, bypass correction workflow, orphan employee-number index records, and create awards from unapproved months.
- Verify the existing Front Office UID allowlist and owner email against the existing development configuration without changing accounts.
- Verify that the wall reads only published award records and does not expose management-only employee or audit collections.
- Resolve the Tracker Hosting directory mismatch without changing production Hosting settings.

## Stage 1 disposition

**Architecture baseline documented; security review remains open.** No production configuration, production data, deployed rules or Hosting deployment has been changed. Do not proceed to production rollout. The hardening items above are prerequisites for closing the Stage 1 security gate.

## Follow-up inspection — current development head

**Latest inspected Tracker development head:** `e3497a25ebb07b1a90484ed285d1c2d9996e0511`  
**PR #3:** open; base `main`; head `employee-management-development`; not merged.  
**Front Office development head:** `07b71f9ae76b6f8552936f9987e91893a80cb076`.

The original baseline above records the commit that was first inspected. This follow-up records the newer branch head and does not replace that historical baseline.

### Additional findings from matching rules to actual UI writes

1. **Employee-number transaction shape confirmed.** Profile save reads the profile and new index entry, optionally reads the old index entry, deletes the old index entry when the number changes, and writes the new index entry, profile and audit in one Firestore transaction. Any index hardening must support this exact atomic sequence. It must also prevent deleting an index entry while the matching profile still points to that number.
2. **Monthly performance create is a real write path.** The UI creates or replaces the employee/month performance document during the monthly input save. The current create rule lacks the same month-editability guard used by update. This is a confirmed rule gap, not merely a theoretical concern.
3. **Correction workflow is incremental.** When a correction affects multiple employees, the UI approves one employee revision at a time. The correction document remains Pending management approval while progress fields are updated, then becomes Approved after the final employee. Rejection is permitted only before any employee revision has been applied. A secure rule must model these exact transitions rather than simply permit a generic Pending → Approved/Rejected update.
4. **Approval is a multi-document batch.** The UI approves employee performance snapshots, creates Gold/Silver award documents, updates employee profile award summaries and changes the monthly cycle to Approved in one batch. Rules must validate the related cycle, source performance and audit writes using post-transaction state where required.
5. **Publication is a separate batch.** The UI changes only the cycle publication status and publication metadata, with an audit event. This supports a narrow Approved → Published field allowlist.
6. **Audit action names are operation-specific.** The current UI uses distinct actions for profile creation/update, photo update, monthly input creation/recalculation, approval, publication, settings, job snapshots, delay reviews/attributions, quality reporting/verification, attendance and score corrections. The audit rule must validate these action families without blocking legitimate existing batches.
7. **No repository package manifest was found at the root.** The existing pure model tests use Node's built-in `node:test`; this does not establish that Firestore Emulator tests are configured. The repository's tracked workflows and dependency files still need a targeted inventory before choosing a reproducible rules-test setup.

### Implementation decision

Do not patch Firestore rules by broadening access or by guessing at incomplete transaction schemas. The next safe step is to map every write path and its complete document shape, then implement narrowly scoped rule helpers and automated emulator tests together. In particular, retain immutable approved performance documents and correction revisions, enforce number-index/profile consistency, and verify award sources against approved cycle/performance records.

**Stage 1 remains open.** No Firestore rules, application code, live data, Hosting configuration or production branch were changed during this follow-up inspection.

### Hosting workflow verification correction

The earlier note that the Tracker Hosting directory was unresolved is narrowed after inspecting `.github/workflows/firebase-hosting-main.yml`: the workflow explicitly creates `public/` and copies the root app files into it before the live Hosting action. The repository's configured GitHub Actions deployment path is therefore consistent with `firebase.json`. The only remaining operational note is that a fresh local checkout does not contain the generated `public/` directory until the workflow's preparation commands are run. This is not a reason to modify Hosting configuration.

The Front Office workflow separately deploys the `frontoffice` Hosting target from its `public/` directory. Its development rules-addition file is a documented additive snippet and correctly points to the Tracker repository's Employee Management rules as the source of truth; it must not be deployed as a separate competing rules file.

### PR scope note

The open PR #3 targets `main` from `employee-management-development`. At the latest comparison it is 109 commits ahead and 0 behind, with the feature branch's changes represented in the PR. This is recorded for review context only; the PR remains unmerged.

### Calculation test coverage added

Added `employee-management/tests/labour-metrics.test.js` to cover:
- Efficiency boundaries at 50%, 75% and 100%.
- Utilisation boundaries at 50% and 85%.
- Productivity boundaries at 50%, 75% and 100%.
- Proof that Available Hours does not replace Actual Hours Worked or Hours Attended as a denominator.
- Incomplete results when actual or attended hours are zero.

Added `.github/workflows/employee-management-tests.yml`, a Node 20 GitHub Actions workflow that runs the repository's built-in Node test suite on development-branch pushes and relevant pull-request changes. The workflow has not yet produced a run result for the latest commit, so these tests are **added but not yet reported as passed**. Firestore Emulator security tests remain a separate requirement; this workflow does not claim to test Firestore rules.

### CI execution confirmation — corrected test commit

The corrected development commit `3d12080475131e49b787e0c4d05df9c375541d06` was checked against its GitHub Actions push run (`53252198833`). The workflow **Employee Management unit tests** completed with conclusion **success**. The Node test step passed; this confirms the current unit-test workflow only, not Firestore Security Rules. Firestore Emulator rule tests and the S1–S6 hardening work remain outstanding. No production deployment or live data change was made.

### Transaction inventory — matched against current management UI

A source-level inventory of the current `employee-management.html` write paths was completed on the development branch. This inventory is a basis for rules-test cases; it is not a claim that the current rules enforce every relationship.

- **Profile and employee-number transaction:** reads the profile, requested number index and (when changing numbers) old index; may delete the old index; writes the new index, profile, profile audit and optional photo/photo audit atomically.
- **Monthly input batch:** writes attendance and monthly performance records with separate audit entries, and writes the monthly cycle plus its audit. The performance create path currently has no month-editability check in rules, unlike the update path.
- **Monthly approval batch:** updates approved performance snapshots, creates award records, updates employee profile award summaries, and changes the monthly cycle to Approved, with audit records for each affected document.
- **Publication batch:** updates the cycle's Published status and publication metadata with a matching audit entry.
- **Delay review transaction:** updates the job snapshot, creates per-employee delay attributions and audits, and may create a score-correction request and audit for an already approved month.
- **Quality verification transaction:** updates the quality issue and audit; for an approved or published original delivery month it also creates a pending score-correction request and audit.
- **Correction approval batch:** updates the applicable source record/attribution, creates a new monthly performance revision rather than rewriting the approved snapshot, updates the employee's latest approved summary, and advances correction progress, with audit records.
- **Correction rejection batch:** updates the source record's correction state and the correction request's review state, with audit records.

The rules review must preserve these atomic write groupings and the incremental per-employee correction workflow. The existing generic audit helper checks target collection, target ID and actor linkage, but it does not yet validate operation-specific action names or the before/after payload. The current award create rule also does not validate its source performance and cycle state. No rule changes were made as part of this inventory.

### Audit action inventory — extracted from current management UI

The current UI's explicit audit action strings include the following operation families. This list is an inventory for the future allowlist; it is not yet enforced by Firestore Rules.

- **Profile and photo:** `profile-created`, `profile-updated`, `profile-photo-updated`.
- **Monthly inputs and cycle:** `attendance-inputs-created`, `attendance-inputs-updated`, `monthly-performance-calculated`, `monthly-performance-recalculated`, `monthly-cycle-created`, `monthly-cycle-recalculated`.
- **Approval, awards and publication:** `monthly-performance-approved`, `monthly-award-created`, `approved-score-and-award-summary-updated`, `monthly-cycle-approved`, `monthly-cycle-published`.
- **Settings and job snapshots:** `scoring-settings-created`, `job-snapshot-created`.
- **Delay review:** `delay-assessment-reviewed`, `delay-attribution-created`.
- **Quality and correction requests:** `quality-issue-created`, `quality-issue-updated`, `quality-issue-verified`, `quality-issue-rejected`, `score-correction-requested`.
- **Correction approval/rejection:** `quality-score-correction-approved`, `delay-score-correction-approved`, `absence-score-correction-approved`, `approved-month-performance-corrected`, `latest-approved-score-corrected`, `score-correction-employee-approved`, `quality-score-correction-rejected`, `delay-score-correction-rejected`, `absence-score-correction-rejected`, `score-correction-rejected`.
- **Unauthorized absence:** `unauthorized-absence-recorded`.

The rule design must map each action to its target collection and permitted operation. For example, Front Desk remains limited to `quality-issue-created` and `quality-issue-updated` on pending quality issues. Management-only actions must remain owner-only. The action strings alone are not sufficient proof of audit integrity: the rules must also validate actor identity, target linkage, immutable creation metadata, and appropriate before/after fields.

**Coverage note:** this inventory was extracted from the current development-branch UI source. It should be rechecked after any UI write-path changes and before finalizing rule allowlists.


## Security hardening progress — 2 January 2027

The following narrow rule changes have now been implemented on `employee-management-development`:

- **S2 — monthly performance creation:** a new `employeeMonthlyPerformance` record must belong to an editable month. A new record can no longer be created after the associated cycle is Approved or Published. The separate score-correction workflow remains the intended path for post-approval changes.
- **S1 — monthly cycle transitions:** updates are now field-restricted by transition. Recalculation while Pending Inputs / Ready for Review has a limited input-field allowlist; Ready for Review → Approved permits approval and ranking metadata only; Approved → Published permits publication metadata only. Scoring snapshots and approval metadata cannot be changed as part of publication.

The Firestore Emulator test suite has also been expanded to cover:
- Front Desk creation of a pending quality issue with its matching audit entry in the same batch.
- Rejection of Front Desk attempts to create an already-verified issue or edit an issue after management verification.
- Non-deletability of quality issue records and audit history.
- Rejection of new performance records for an Approved month, while allowing creation for an editable month.
- Successful publication using only publication metadata, and rejection of a publication batch that also changes the approved scoring snapshot.

The first expanded Emulator run completed successfully before the S1/S2 rule hardening. The Emulator and unit-test workflows for the subsequent S1/S2 hardening commit are running; their result must be checked before marking these new rule cases validated. S3–S6 remain open. No production rules, live data, main branch or Hosting deployment have been changed.


## Further rule work — score corrections and employee-number index

Additional development-branch changes:

- **S3 — score corrections:** correction creation is limited to the supported source types (quality, delay, attendance), a non-empty employee list, the pending-approval state, and the authenticated creator. Updates now use separate paths for incremental employee approval and rejection. Approval progress must grow by exactly one employee, retain all previously approved employee IDs, stay within the original employee list, add one revised performance reference, and require award review. The final status can become Approved only when every listed employee has been processed. Rejection is blocked once any employee has been revised and cannot change the original employee list.
- **S4 — employee-number index:** profile creation/update and number-index writes now cross-check each other using the post-transaction state. Existing index ownership cannot be transferred to another employee. An old number index can only be released when the profile no longer references it, and changing a number must reserve the replacement and release the old index atomically.

Emulator coverage has been added for valid/invalid correction creation, one-at-a-time approval, out-of-list employee rejection, rejection after progress, premature final approval, index reservation, index hijacking, deletion while still referenced, and atomic number replacement.

The first S3 Emulator run exposed an undefined-field access on the first progress step; the rule expression has been corrected to handle records that do not yet contain progress arrays. The latest Emulator runs for the corrected S3 and combined S3/S4 test set are pending. These findings are not marked closed until those runs pass.


### S3 and S4 validation result

The corrected score-correction and employee-number index test suite completed successfully in GitHub Actions after the first-progress-step rule fix:
- Incremental correction approval and completion-state checks passed.
- Rejection after partial progress was denied as intended.
- Invalid employee attribution and premature final approval were denied.
- Employee number reservation, anti-hijack, referenced-index protection, and atomic replacement tests passed.
- Calculation/profile model unit tests also passed on the same development line.

### S5 — award-source validation in progress

Award creation has now been narrowed to the approval transaction: the award must match the Approved cycle's Gold/Silver winner, the corresponding approved monthly performance snapshot and score, and the employee profile. The award ID, creator, star value, and audit link are also checked. Emulator tests cover valid Gold creation, a non-winner, and an unapproved performance snapshot. The new S5 Emulator run is pending; S5 is not yet marked closed.


### S5 validation result

The expanded Firestore Emulator run for the award-source restrictions passed:
- Valid Gold award creation in the same atomic approval batch was accepted.
- Award creation for an employee who is not the recorded winner was denied.
- Award creation without an approved employee performance snapshot was denied.

### S6 — audit integrity hardening in progress

The audit layer now has a collection-to-action allowlist for the known management UI write operations. Management audit creation must use an allowed action for its target collection and must be written atomically with a target record whose `lastAuditId` points back to that audit document. Front Desk remains limited to quality-issue create/update audit actions, with the same target linkage check. Audit updates and deletes remain denied.

The audit-action mapping and bidirectional target-link checks are being validated against the Emulator suite. S6 remains open until the complete set of current UI write paths is confirmed against the allowlist and the tests pass.


### Approved-month correction revision exception

Review of the actual correction approval transaction found an important exception to the normal closed-month create restriction: the UI creates a new immutable `Approved (Corrected)` performance revision after management approves a correction for an individual employee. The create rule now permits this path only when the same atomic write:
- updates a pending correction for that employee and month;
- adds that employee to the correction's approved list and the new revision ID to its revision list;
- retains the correction source type and month;
- references the previous approved snapshot for the same employee/month with the next revision number; and
- creates the matching audit record.

Ordinary new performance records remain blocked for closed months. A corresponding Emulator test has been added and is awaiting the current test run.

### Audit test adjustment

The first audit-link implementation attempted to construct a Firestore document path from a dynamic collection field, which the Emulator rejected. It has been replaced with explicit, collection-specific target checks. The audit allowlist and orphan-audit tests remain in place; the revised Emulator run is pending.


### S6 validation result — 2 January 2027

The complete Firestore Emulator suite has now passed on development commit `54edbe46e93b691c6384cea66c2756340d5e5cbc`:
- **31 tests passed; 0 failed.**
- The previously failing approved-month correction revision test now passes.
- Its negative counterpart, which denies a revision without a matching approved employee correction step, also passes.
- Audit records remain create-only and the management audit action allowlist is enforced with collection-specific target linkage.
- The linked audit document is resolved once per target validation, and the audit ID type is checked before lookup. This avoids repeated reads while retaining the bidirectional audit/target reference.

The separate Employee Management calculation/profile model workflow also completed successfully on the same commit.

**Stage 1 disposition:** the S1–S6 rule-hardening items now have implementation and Emulator validation evidence. Stage 1 is ready for a broader integration review, not production release. Remaining checks include a final end-to-end review of all current UI write paths against the rule allowlist, verification of Front Desk account permissions and wall read-only data access, and regression checks against the existing Tracker and Front Office applications. No production rules, live data, main branch, Hosting deployment, or PR merge has been changed.


## Latest integration validation — 2 January 2027 (commit 5ffbd48)

The latest development commit `5ffbd485d543ae52fe3f5cff2dd74409336bfcf8` completed both GitHub Actions workflows successfully:

- **Firestore Emulator security suite: 39 passed, 0 failed.** This includes the Front Office booking permission regression coverage, all five Front Desk account identities, management access to the private Tracker owner document, and the existing Employee Management security cases.
- **Employee Management unit suite: 24 passed, 0 failed.** This covers scoring boundaries, attendance denominator rules, external-only delay denominator treatment, quality deduplication, employee identity aliases, profile validation and experience anniversaries.
- The latest commit is the current head of `employee-management-development`; PR #3 remains open and unmerged.

### Dependency audit follow-up

The Firestore Emulator workflow's `npm install` reported **20 dependency vulnerabilities (12 moderate, 7 high, 1 critical)** in the rules-test toolchain. The workflow still completed its 39 security tests successfully, but the dependency findings are not resolved by passing tests. The exact affected dependency paths and safe upgrade options must be identified before changing versions. Do not use a blanket `npm audit fix --force`; this toolchain is development/test-only and dependency upgrades must preserve the Emulator test environment. A committed lockfile and reproducible dependency resolution should also be considered as part of that review.

### Remaining Stage 1 integration work

These results validate the tested rules and pure model cases; they do not close every Stage 1 integration item. Continue with a complete UI-write-to-rules audit, read-only wall access review, and regression review of the existing Tracker and Front Office workflows. No production rules, live records, main branch, Hosting deployment or PR merge has been changed.
