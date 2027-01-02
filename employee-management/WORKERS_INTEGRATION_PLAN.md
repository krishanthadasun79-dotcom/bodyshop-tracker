# Employee Management Workers section — safe integration plan

## Implementation progress

- **Stage A — read-only integration:** completed in the Employee Management Workers overview.
- **Stage B — safe shared write layer:** completed in Tracker main through the revision-safe `OwnerDataRepository` transaction layer and stale-write tests.
- **Stage C — controlled write enablement:** implemented in PR #25 for owner-only leave/OFF and capacity edits. Await CI, merge, Hosting deployment, and controlled owner-account verification before treating it as production-validated.
- **Stage D — retirement decision:** not started. Keep the existing Tracker Workers tab available until Stage C verification and backup/restore checks are complete.

## Decision

Bring the existing Bodyshop Tracker **Workers management capability** into Employee Management as a dedicated **Workers** section. Do not create a parallel leave/OFF data store and do not migrate or delete existing worker availability records.

The existing Tracker remains operational during development and validation. Its Workers tab must not be removed or made read-only until the replacement has passed integration tests and a controlled rollout has been approved.

## Current production data contract (read from the existing Tracker source)

The Tracker reads and writes the Firestore document:

- `privateTracker/ownerData`

The relevant fields are:

- `workers`: existing role-to-name roster.
- `workerLeaveDays`: map keyed by `<worker-role-key>|<employee-name>`; values are date arrays. Existing readers also tolerate objects with a `date` field.
- `workerOffDays`: same key/value convention, kept separate from approved leave.
- `workerCapacities`: map keyed by the existing worker identity key.
- `workerCalendarMonth`: selected shared calendar month.

The existing Tracker uses these fields for availability calendars, worker assignment eligibility, booking capacity and wall visibility. Employee Management already reads the Tracker roster and links it to permanent employee profile IDs through identity keys.

The app currently saves the Tracker's ownerData as a whole-document payload. This is a concurrency hazard if a second application independently edits worker availability while the Tracker is open with stale in-memory data.

## Target Employee Management Workers section

Bring across the existing Workers functions, preserving their current meaning:

1. Worker roster and role/category display.
2. Worker leave and OFF management, including individual and All workers date selection.
3. Existing monthly calendar and date selection behaviour.
4. Worker booking capacity management.
5. Worker availability/assignment context needed by the existing workflow.
6. Existing worker concern/history views where practical, with links to the new employee profiles.

The employee profile ID is the preferred application-level identity. Existing Tracker role/name keys remain supported as compatibility keys until all readers and historical mappings are verified. Do not create duplicate employee profiles for multi-category employees or aliases.

## Required data-safety work before enabling writes from the new app

1. Add a shared, tested ownerData repository layer for both applications.
2. Replace unsafe whole-document last-write-wins saves with optimistic concurrency / transaction-based updates. A stale Tracker instance must detect a newer ownerData revision and reload or ask the owner to refresh; it must never silently overwrite newer worker availability edits.
3. In the Employee Management app, update only the relevant availability/capacity fields in a Firestore transaction after reading the latest ownerData revision. Preserve unrelated vehicle, roster, make and booking-related fields.
4. Add a monotonic revision field (or an equivalent reliable conflict token) and test simultaneous Tracker and Employee Management edits, retries and stale-client rejection.
5. Preserve the existing `workerLeaveDays` and `workerOffDays` structures during the compatibility phase. No bulk conversion or field renaming.
6. Keep approved leave and OFF distinct. Moving a date from one type to the other must remove it from the opposite set, matching current Tracker behaviour.
7. Do not let unauthorised absence records write into either existing map. They remain a separate Employee Management record type and must not change Tracker availability.
8. Do not delete historical availability when an employee is archived, hidden from the wall or removed from active assignment. Preserve historical dates and identity mappings.
9. Add automated tests for legacy string dates, object date entries, duplicate dates, cross-type date replacement, all-workers operations, aliases, multi-category identities, stale writes and concurrent edits.
10. Keep the old Tracker Workers tab available until the new section has passed owner-account integration testing and a backup/restore check.

## Access control

- Only the existing authorized owner/management account can manage worker leave, OFF and capacity.
- Front Office users must not gain access to this management interface or its write operations.
- Wall displays remain read-only.
- Existing Firestore security rules must be reviewed and tested before any production rules change. Do not deploy production Firestore rules without explicit owner approval.

## Rollout sequence

### Stage A — read-only integration
Add the Workers section navigation and read the existing ownerData fields. Compare roster, leave, OFF and capacity values against the Tracker. No writes from the new section.

### Stage B — safe shared write layer
Implement the shared revision/concurrency contract and update the Tracker save path to reject stale writes. Add emulator/unit tests. Do not change the production data schema beyond the additive revision field until tested.

### Stage C — controlled write enablement
Enable leave/OFF/capacity edits in Employee Management for the owner account. Verify each edit in both apps and confirm vehicle records, worker assignments, bookings and availability calculations are unchanged.

### Stage D — retirement decision
Only after successful real-world verification may the old Tracker Workers tab be hidden or changed to a link to Employee Management. Do not delete the old implementation or its data as part of the first rollout.

## Explicit non-goals

- No migration of existing leave/OFF dates to new collections.
- No duplicate leave/OFF records in Employee Management collections.
- No changes to how the Tracker calculates worker availability.
- No changes to Front Office booking permissions or data.
- No automatic conversion of unauthorised absences into approved leave or OFF.
- No production Firestore rules deployment or production data rewrite as part of this plan.
