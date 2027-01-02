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

The Tracker development branch has `firebase.json` configured with `public` as the Hosting directory, while the tracked application entry points are at repository root and there is no tracked `public/` directory. This mismatch must be resolved only after confirming the intended deployment layout and existing Hosting target. No Hosting configuration has been changed.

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
