# Employee Management — Development Foundation

This folder contains the isolated, additive foundation for the Workshop Employee Management system. It is deliberately separate from the existing vehicle tracker code while calculations and data contracts are validated.

## Safety and integration boundaries

- Development only: this work is committed to `employee-management-development`.
- Do not deploy this branch or change production Firebase data/rules as part of this foundation.
- The existing `privateTracker/ownerData` document remains the source of the live worker roster, approved leave dates and OFF dates. Employee Management reads this data; it must not rewrite or reshape it.
- The Front Office continues to read the Tracker roster and write only its existing booking collections. It must not write employee performance or profile records.
- New employee records will use separate collections and narrow security-rule additions after the complete access model is reviewed.
- Existing employee names and role identities are linked to permanent internal employee IDs. Historical aliases (including Vinodha/Vinodhan and Thiraj's former Detailer role) must resolve to the same person, not duplicate profiles.
- Existing concern notes on vehicle records are observations only. They are not verified quality issues and must never enter the quality score automatically.

## Confirmed monthly score model

Default weights (management-configurable, with a required total of exactly 100):

| Measure | Weight |
|---|---:|
| Hours Sold | 20 |
| Efficiency | 10 |
| Utilisation | 10 |
| Productivity | 10 |
| Attendance | 10 |
| On-time Job Completion | 20 |
| Quality of Work | 20 |

Formulas:

- Efficiency = Hours Sold / Actual Hours Worked × 100
- Utilisation = Actual Hours Worked / Hours Attended × 100
- Productivity = Hours Sold / Hours Attended × 100
- Hours Attended = Attended working days × configured standard daily hours (initially 8)
- Attended working days = days in month − unique OFF days − unique approved leave days − unauthorized absence days.
- Attendance issue rate = (late arrivals + unauthorized absence days) / scheduled working days × 100.
- Scheduled working days = days in month − unique OFF days − unique approved leave days. Unauthorized absence is not removed from this denominator.
- On-time and quality rates use each employee's own eligible-job denominator. External-only jobs remain in the denominator; they contribute zero employee responsibility weight.
- Responsibility weights: employee-related = 1.0; mixed employee/external = 0.5; external-only = 0.0.
- Multiple responsible employees each receive the full responsibility weight; weights are not divided between them.
- Repeated defects for the same employee on the same vehicle count once in that employee's monthly quality numerator, while each defect remains in the issue register.

## Default scoring thresholds

- Hours Sold: 120+ = full points; 70 to below 120 = 75% of points; below 70 = 50% of points.
- Efficiency: 100%+ = full points; 75 to below 100% = 50%; 50 to below 75% = 30%; below 50% = 0.
- Utilisation: 85%+ = full points; 50 to below 85% = 50%; below 50% = 0.
- Productivity: same thresholds as Efficiency.
- Attendance: zero issues = full points; issue rate below 50% = 50%; 50% through 100% = 0.
- On-time and Quality: zero weighted issue rate = full points; below 50% = 50%; 50% through 75% inclusive = 25%; above 75% = 0.

The calculation engine returns an incomplete result when a measure cannot be calculated (for example, zero eligible jobs or a zero hour denominator). It does not silently award perfect points for a missing denominator. Management review must resolve non-applicable measures before approval.

## Monthly workflow and governance

- Input window: normally the 1st–7th of the following month.
- When all required inputs are complete, calculate immediately and mark Ready for Review; do not wait until the 7th.
- Statuses: Pending Inputs → Ready for Review → Approved → Published.
- No automatic approval or publication.
- Approved months are immutable snapshots. Corrections are append-only revisions with actor, timestamp, reason, before/after values and approval history.
- A late-reported quality issue belongs to the vehicle's original delivery month. Reported and verification dates remain separate. It affects an approved month only after management verifies responsibility and approves a score correction.
- Awards: Gold = highest approved score; Silver = second-highest approved score. Ties require management review; the engine does not invent a tie-break.
- Cumulative stars never reset.

## Initial additive Firestore collection plan (not created by this foundation)

- `employeeProfiles`
- `employeeNumberIndex`
- `employeeProfilePhotos`
- `employeeJobRecords`
- `employeeDelayAttributions`
- `employeeMonthlyPerformance`
- `employeeMonthlyCycles`
- `employeeQualityIssues`
- `employeeAttendanceRecords`
- `employeeUnauthorizedLeave`
- `employeeScoringSettings`
- `employeeAwards`
- `employeeScoreCorrections`
- `employeeAuditLogs`

## Next implementation stages

1. Validate pure calculations and edge cases with automated tests.
2. Add owner-only Employee Management screens and employee profile lifecycle, without touching existing Tracker save payloads.
3. Add attendance, delay attribution and verified quality registers with append-only audit history.
4. Add monthly review, approval, correction and award workflows.
5. Add read-only wall-display sections and employee portrait/video assets.
6. Review security rules and backup/restore plan; only then request approval for a controlled production rollout.

No employee collection, live Firestore record, production rule or Hosting deployment is created or changed by the calculation foundation.
