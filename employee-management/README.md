# Employee Management development

## Current files

- `../employee-management.html` — owner-only profile administration page, linked from the Tracker Options screen.
- `engine.js` — pure monthly KPI, attendance, responsibility-weighting and score calculation functions.
- `profile-model.js` — roster identity reconciliation, legacy aliases, employee-number validation and anniversary-based experience.
- `ENGINE_SPEC.md` — confirmed score model and implementation boundaries.
- `DATA_MODEL.md` — proposed Firestore schema and access model.
- `tests/` — automated calculation and profile-model tests.

## Workers integration status

The Employee Management Workers section is being advanced from read-only preview to controlled owner-only management:

- Approved leave and OFF use the existing `privateTracker/ownerData` maps; no parallel leave/OFF collection is created.
- The calendar supports one employee or all current employees, selected dates, and removal of saved dates.
- Booking capacity is edited per active Tracker role key, so employees with multiple categories retain separate category capacities.
- Every write reads the latest ownerData revision and commits through `OwnerDataRepository`. A concurrent Tracker edit causes a conflict and refresh instead of a stale overwrite.
- Unauthorized absenteeism remains in `employeeUnauthorizedLeave`; it is shown separately and never changes Tracker leave/OFF or booking availability.
- The old Tracker Workers tab remains available during owner-account verification.

The implementation is in PR #25. Automated unit and inline-script syntax tests are included. Live owner-account verification is still required after deployment; no production Firestore rules or records are changed by this code PR.

## Test locally

From the repository root, with Node.js installed:

```bash
node --test employee-management/tests/*.test.js
```

The calculation and profile model do not require third-party packages.

## Current profile page behaviour

- Authenticates only the existing Tracker owner account.
- Reads the existing Tracker roster and leave-independent employee directory data.
- Displays the current 14 employees from the Tracker roster and lets management set up or edit profile records.
- Requires a unique company employee number, one or more job categories, completed experience years, an experience reference date and an explicit Meet the Team visibility setting.
- Keeps employee names linked to the Tracker roster.
- Compresses profile images in the browser and stores them in a separate Firestore photo document; it does not use Firebase Storage.
- Writes profile, employee-number index and audit records in one Firestore transaction.
- Does not modify `privateTracker/ownerData`, vehicles, workers, leave/OFF dates, capacities or Front Office bookings.

## Not yet enabled in production

The additive Employee Management collections and security rules are now committed in the repository `main` branch. The Firestore Emulator security-test workflow passed after the integration was merged, including owner profile access, employee-number reservation, audit linkage and Front Desk restrictions. This verifies the rules source against the Emulator test suite; it does not prove that the same rules have been deployed to the live Firebase project. The Hosting workflow deploys website files only and does not publish Firestore rules. Before relying on profile saves in production, confirm that the live Firestore rules match the reviewed `main` version and perform a controlled owner-only profile save/read-back test. Do not create or modify live employee records as part of a code-only deployment.

Firebase Hosting delivery is now configured in `.github/workflows/firebase-hosting-main.yml`: the workflow stages `employee-management.html` and its two runtime dependencies (`employee-management/profile-model.js` and `employee-management/engine.js`) into `public/` before deploying. The live Hosting deployment completed successfully after PR #4 was merged. This confirms file delivery, not end-to-end browser or Firestore write functionality.

## Front Office quality reporting

The Front Office development branch adds a Quality tab to `public/index.html`:

- Front Desk can report a concern against a vehicle currently marked Delivered in the Tracker.
- The form snapshots the Tracker vehicle ID, job card, registration and original Delivered-stage date.
- New reports remain Pending verification.
- Front Desk can edit reporting details while the issue remains pending.
- Front Desk cannot set the performance month, verify/reject an issue, assign employee responsibility or change scoring weights.
- Each create/edit is written with a fresh append-only audit record in the same Firestore transaction.
- The Tracker development rules restrict Front Desk writes to the reporting fields only. Management verification and attribution remain owner-only.

The Front Office form does not write to `privateTracker/ownerData`, employee profiles, monthly scores or awards.

## Management quality verification

The owner-only Employee Management page now lists Front Office quality reports and supports:

- Verifying or rejecting a pending issue with mandatory management remarks.
- Setting the performance month from the original Delivered-stage date, not the complaint date.
- Assigning one or more responsible employees and the applicable job category.
- Applying the full 100% or 50% responsibility weight to each selected employee; the weight is never divided.
- Recording external-only issues with zero employee attribution.
- Creating an audited score-correction request when the original month is already Approved or Published. Those attributions remain excluded from scoring until the monthly revision workflow approves the correction.

The correction request is intentionally not auto-approved and does not overwrite an approved monthly score. The approval action will be completed with the monthly performance revision workflow.

## Delivered job snapshots and delay review

The owner console can now sync successfully Delivered vehicles into immutable `employeeJobRecords` snapshots. Each snapshot stores the original expected delivery date/time, actual Delivered-stage date/time, original delivery month, employee assignments and delay-review status. Re-running sync does not overwrite existing snapshots.

Late jobs require management classification as employee-related (100%), mixed (50%) or external-only (0%). Every selected responsible employee receives the full weight. A late job classified after its month is Approved or Published creates a pending score-correction request; the attribution remains excluded from scoring until that correction is approved. Jobs with no expected delivery date remain flagged for management resolution and are not silently treated as on-time.


## Approved-month score corrections

Management can review a pending quality, delivery-delay or attendance correction. Approval is applied one employee at a time, with mandatory remarks, and creates a new immutable approved monthly performance revision. The original approved performance record remains unchanged. Source records, correction progress, new score revisions and profile latest-score changes all receive audit entries. Completed corrections are flagged for a separate Gold/Silver award review; existing award stars are not silently changed.


## Employee award animation path

Employee profiles now support an optional site-relative MP4 path such as `/employee-media/employee-104.mp4`. The wall display already reuses the profile animation on both Gold and Silver award slides and falls back to the compressed portrait when no animation is configured. The profile editor validates the path and records it in the profile audit. This field does not upload a video: the matching MP4 must be added to the Firebase Hosting asset set separately. No employee media files or production data are included in this change.
