# Employee Management — Data Model and Access Design

This is the planned Firestore contract. It documents the data structures before any collection is created. All documents are additive and separate from `privateTracker/ownerData`.

## 1. Employee profiles

Collection: `employeeProfiles/{employeeId}`

- `employeeId`: permanent internal document ID; never reused.
- `employeeNumber`: existing company employee number entered by management; unique across active and historical profiles.
- `name`: canonical employee name.
- `jobCategories`: one or more of `technician`, `panelbeater`, `painter`, `detailer`, `tirealignment`.
- `identityKeys`: legacy/current Tracker role-name keys linked to this person.
- `experienceBaseYears`: completed whole years entered by management.
- `experienceReferenceDate`: anniversary anchor used to increment experience automatically.
- `photoDocumentId`: reference to a separately stored compressed image document.\n- `animationUrl`: optional site-relative MP4 path matching `/employee-media/{filename}.mp4`; the same employee animation is reused on Gold and Silver award slides. The video file itself must be deployed as a static Hosting asset; it is not uploaded to Firestore.
- `wallVisibility`: whether the profile appears in Meet the Team; this does not affect scoring or history.
- `createdAt`, `createdBy`, `updatedAt`, `updatedBy`.

No date of birth or employment-status field is stored. Latest monthly score and cumulative stars are derived from approved performance and award records, not manually edited profile fields.

A companion `employeeNumberIndex/{normalisedEmployeeNumber}` document is planned so employee-number uniqueness can be enforced transactionally. Profile creation/update must atomically reserve the new number and release an old number only after the profile change is validated. Employee numbers are never used as internal document IDs.

Collection: `employeeProfilePhotos/{employeeId}`

- `employeeId`, `mimeType`, `imageDataUrl`, `width`, `height`, `byteLength`, `updatedAt`, `updatedBy`.
- The browser resizes and compresses the management-uploaded image before saving. Enforce a conservative encoded-size ceiling (target no more than 600 KiB) so the document stays safely below Firestore's 1 MiB document limit. Photos are stored separately so employee profile documents and normal profile queries stay small.
- Do not use Cloud Storage for Firebase for this project while the Spark-only requirement remains: Firebase currently requires the Blaze plan to use Cloud Storage.

## 2. Job completion snapshots

Collection: `employeeJobRecords/{jobRecordId}`

- Source identifiers: `sourceVehicleId`, `jobCardNumber`, `registration`, optional `sourceBookingId`.
- Delivery facts: `deliveryStatus`, `deliveredAt`, `originalExpectedDeliveryAt`, `actualDeliveredAt`.
- `performanceMonth`: month derived from the original actual delivery date.
- `employeeIdsByCategory`: employee IDs assigned to the job, captured as a snapshot at delivery.
- `trackerIdentityKeysByCategory`: original role-name keys for traceability.
- `eligibleForScoring`: true for successfully Delivered jobs; false for Job not done and other explicitly excluded records.
- `isLate`, `delayReviewStatus` (On time / Pending review / Reviewed / Missing expected delivery date), and `delayAssessment` containing classification, weight, responsible employee IDs, review actor/time and remarks.
- `dateRevisionHistory`: append-only original/revised expected dates, reason, actor and timestamp.
- `createdAt`, `createdBy`.

Every eligible delivered job remains in the workshop denominator, including external-only jobs. Each employee's denominator includes only eligible jobs in which that employee participated. Employee responsibility for a delay is recorded separately; assignment alone does not mean the employee caused a delay.

## 3. Delay attribution

Collection: `employeeDelayAttributions/{attributionId}`

- `jobRecordId`, `jobId` (source Tracker vehicle ID), `employeeId`, `performanceMonth`.
- `classification`: `employee-related`, `mixed`, or `external-only`.
- `weight`: 1, 0.5 or 0.
- `reasonCategory`, `managementRemarks`.
- `reviewStatus`, `reviewedBy`, `reviewedAt`.
- `createdAt`, `createdBy`, `updatedAt`, `updatedBy`.

An external-only job has zero employee attribution but remains in the denominator. Multiple responsible employees each receive the full weight. Do not divide the weight between them.

## 4. Quality issue register

Collection: `employeeQualityIssues/{issueId}`

Each defect is a separate document and links to one original job record (initially by Tracker vehicle ID, job card, registration and original delivery date; management confirms the job link during verification).

- Source: `jobRecordId`, `sourceVehicleId`, `jobCardNumber`, `registration`.
- Dates: `reportedAt`, `concernDate`, `verifiedAt`, `rectifiedAt`, `closedAt`.
- Reporter: `reportedBy`, `reporterName`, `source` (Customer / Workshop inspection / Other).
- Defect: `description`, `issueCategory`, `severity`, `reworkRequired`.
- Responsibility: `attributions[]` containing `employeeId`, `jobCategory`, `classification`, `weight`, `managementRemarks`.
- `originalDeliveryDate`: delivery-date reference copied from the Tracker's Delivered stage history. Front Office may correct it while the issue is Pending verification; management confirms and freezes the reference during verification.
- `performanceMonth`: set by management from the original delivery date, never from the complaint date. Front Office cannot set or edit this field.
- Workflow: `status` (Pending verification / Verified / Rejected / Rectification in progress / Closed).
- `createdAt`, `createdBy`, `updatedAt`, `updatedBy`.

Front Office and management may submit and edit issue-description/reporting fields while an issue is Pending verification. Front Office cannot set the performance month, verify/reject, classify responsibility, attribute employees or change scoring weight. Only management may perform those actions or approve a correction to a previously approved month. A customer concern or existing Tracker `concerns` note is never automatically a verified quality issue.

For scoring, include only verified and management-approved attributions. Multiple defects for the same employee and same job are retained as separate issue documents but collapse to one weighted employee/job entry for that employee's monthly numerator.

## 5. Attendance and unauthorized absence

Collection: `employeeAttendanceRecords/{employeeId_YYYY-MM}`

- Employee/month identity.
- Snapshot of Tracker OFF dates and approved leave dates used for the calculation.
- Unauthorized absence dates, late-arrival count and management notes.
- Scheduled working days, attended days, standard daily hours, hours attended.
- Actual hours worked, hours sold and available hours entered by management.
- Input actor/timestamps and source snapshot metadata.

Collection: `employeeUnauthorizedLeave/{absenceId}`

- `employeeId`, `date`, `reason`, `recordedBy`, `recordedAt`.
- `status`: recorded / corrected / voided, with reason and audit history.
- This is separate from the existing approved Tracker leave and OFF maps. Do not change those maps to represent unauthorized absence.

## 6. Monthly cycle and performance snapshots

Collection: `employeeMonthlyCycles/{YYYY-MM}`

- `status`: Pending Inputs / Ready for Review / Approved / Published.
- `inputWindowStart`, `inputWindowEnd`.
- `weightsSnapshot`, `thresholdsVersion`, `standardDailyHoursSnapshot`.
- `calculatedAt`, `reviewedAt`, `approvedAt`, `publishedAt`.
- `approvedBy`, `publishedBy`, `revisionNumber`.
- `approvalSummary` and correction links.

Collection: `employeeMonthlyPerformance/{employeeId_YYYY-MM}`

- `employeeId`, `performanceMonth`.
- Input snapshots: hours sold, actual hours worked, available hours, attendance counts/dates, eligible job IDs, delay attributions and verified quality attributions.
- `automaticMetrics`, `automaticPoints`, `automaticTotalScore`.
- `managementAdjustments` with reason, actor and timestamp.
- `finalPoints`, `finalTotalScore`, `completionState`.
- `revisionNumber`, `approvedSnapshot`.

Approved records are immutable. A correction creates a new revision linked to the prior revision; it never overwrites or erases the original calculation.

## 7. Scoring settings and awards

Collection: `employeeScoringSettings/{settingsId}`

- Effective date/month, seven weights (must total exactly 100), thresholds, standard daily hours (initially 8), version, actor and timestamp.
- Each monthly cycle stores a full settings snapshot so future setting changes cannot rewrite history.

Collection: `employeeAwards/{awardId}`

- `employeeId`, `performanceMonth`, `awardType` (Gold / Silver), approved score, ranking review, approval and publication timestamps.
- Cumulative star totals are derived from immutable award records; never reset.
- Tied top scores are held for management review; no automatic tie-break is assumed.

## 8. Approved-month score corrections

Collection: `employeeScoreCorrections/{correctionId}`

- `sourceType` (quality / delay / attendance), `sourceRecordId`, optional `qualityIssueId` / `delayJobRecordId`, `performanceMonth`, `employeeIds[]`, `approvedEmployeeIds[]`, `reason`, `reviewRemarks`, `revisedPerformanceIds[]`, `awardReviewRequired`.
- `status`: Pending management approval / Approved / Rejected.
- `createdAt`, `createdBy`, `reviewedAt`, `reviewedBy`, `lastAuditId`.
- A verified issue reported after its original month has already been Approved or Published creates a pending correction request. Its employee attributions remain `approved: false` and are excluded from scoring until the correction is approved.
- Approving a correction creates new monthly performance revisions for affected employees and retains the original approved documents unchanged.

## 9. Audit history

Collection: `employeeAuditLogs/{auditId}`

- Target collection/document, action, actor UID/name, timestamp, reason.
- Before/after field snapshots (only the changed fields).
- Related job, employee, issue, month and revision identifiers.
- Audit entries are append-only; clients cannot edit or delete them.

Every material change to profiles, attendance, delay attributions, quality issues, monthly inputs, approvals, corrections and awards must create an audit entry in the same atomic Firestore batch/transaction as the change.

## 10. Access model to implement after rules review

- Workshop owner: full management access to employee records, verification, scoring, approval, corrections and publication.
- Front Office: create and edit the report/description portion of quality issues only. No access to employee scores, employee numbers, profile photos, scoring settings, attribution, verification, awards or approval.
- Wall display: read-only access to published/approved display data only; no writes.
- Existing Front Office booking permissions and UIDs remain unchanged.
- Existing Tracker owner access remains unchanged.
- No broader wildcard rule is added. Rules must explicitly validate allowed fields and preserve audit-log append-only behavior.

## 11. Deployment prerequisites

Before production:
1. Export and securely back up current Firestore data.
2. Confirm actual deployed Firestore rules (the repository's current `firestore.rules` contains only the owner rule for `privateTracker`; the Front Office repo contains an additive rules snippet, so the deployed ruleset must be reconciled rather than replaced).
3. Resolve the Tracker repository Hosting-path discrepancy: its `firebase.json` currently names `public`, but the development branch root contains `index.html` and no `public/` directory. Do not deploy until the intended Hosting source is confirmed.
4. Test owner/front-desk permissions with test accounts and Firestore Emulator or a non-production Firebase project.
5. Obtain explicit approval before creating production collections, changing deployed rules or deploying Hosting.


Approved-month corrections are never applied by overwriting the original performance document. Each employee correction creates a new approved revision document with `revisionNumber`, `previousRevisionId`, `correctionId` and a complete recalculated score snapshot. The correction record tracks per-employee progress. Award records are not silently changed; a completed score correction flags `awardReviewRequired` for separate management review.
