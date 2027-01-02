"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const engine = require("../engine.js");

test("default weights total exactly 100", () => {
  assert.equal(Object.values(engine.DEFAULT_WEIGHTS).reduce((a, b) => a + b, 0), 100);
  assert.throws(() => engine.validateWeights({ hoursSold: 19 }), /total exactly 100/);
  assert.throws(() => engine.validateWeights({ ...engine.DEFAULT_WEIGHTS, quality: 19 }), /exactly 100/);
});

test("attendance uses unique OFF and approved leave days and keeps unauthorized absence in denominator", () => {
  const result = engine.calculateAttendance({
    year: 2027,
    month: 1,
    offDates: ["2027-01-01", "2027-01-08", "2027-01-15", "2027-01-22"],
    approvedLeaveDates: ["2027-01-03", "2027-01-04"],
    unauthorizedAbsenceDates: ["2027-01-10"],
    lateArrivals: 2,
    standardDailyHours: 8
  });
  assert.equal(result.daysInMonth, 31);
  assert.equal(result.scheduledWorkingDays, 25);
  assert.equal(result.attendedDays, 24);
  assert.equal(result.hoursAttended, 192);
  assert.equal(result.attendanceIssueRate, 12);
});

test("overlapping OFF and approved leave dates are not double-subtracted", () => {
  const result = engine.calculateAttendance({
    year: 2027,
    month: 2,
    offDates: ["2027-02-01"],
    approvedLeaveDates: ["2027-02-01", "2027-02-02"],
    unauthorizedAbsenceDates: ["2027-02-02", "2027-02-03"],
    lateArrivals: 0
  });
  assert.equal(result.scheduledWorkingDays, 26);
  assert.equal(result.unauthorizedAbsenceDays, 1);
  assert.equal(result.attendedDays, 25);
});

test("weighted delay rate retains external-only eligible jobs in the denominator", () => {
  const jobs = Array.from({ length: 20 }, (_, i) => "job-" + (i + 1));
  const attributions = [
    { jobId: "job-1", weight: 1, approved: true },
    { jobId: "job-2", weight: 1, approved: true },
    { jobId: "job-3", weight: 0.5, approved: true },
    { jobId: "job-4", weight: 0.5, approved: true }
  ];
  const result = engine.weightedJobRate(jobs, attributions, { requireApproved: true });
  assert.equal(result.eligibleJobs, 20);
  assert.equal(result.weightedJobs, 3);
  assert.equal(result.rate, 15);
});

test("multiple defects for one employee and vehicle count once in quality rate", () => {
  const result = engine.weightedJobRate(
    ["job-a", "job-b"],
    [
      { jobId: "job-a", weight: 1, verified: true, approved: true },
      { jobId: "job-a", weight: 0.5, verified: true, approved: true },
      { jobId: "job-b", weight: 0, verified: true, approved: true }
    ],
    { requireVerified: true, requireApproved: true }
  );
  assert.equal(result.weightedJobs, 1);
  assert.equal(result.rate, 50);
});

test("unverified or unapproved quality issues do not affect score", () => {
  const result = engine.weightedJobRate(
    ["job-a", "job-b"],
    [
      { jobId: "job-a", weight: 1, verified: false, approved: true },
      { jobId: "job-b", weight: 1, verified: true, approved: false }
    ],
    { requireVerified: true, requireApproved: true }
  );
  assert.equal(result.weightedJobs, 0);
  assert.equal(result.rate, 0);
});

test("responsibility classification maps employee, mixed and external-only to agreed weights", () => {
  assert.equal(engine.classifyResponsibility("employee-related"), 1);
  assert.equal(engine.classifyResponsibility("mixed"), 0.5);
  assert.equal(engine.classifyResponsibility("external-only"), 0);
  assert.throws(() => engine.classifyResponsibility("unknown"), /Responsibility/);
});

test("zero eligible jobs remain incomplete rather than receiving automatic perfect points", () => {
  const attendance = engine.calculateAttendance({ year: 2027, month: 1, lateArrivals: 0 });
  const result = engine.calculateMonthlyScore({
    hoursSold: 100,
    actualHoursWorked: 100,
    availableHours: 176,
    attendance,
    eligibleJobs: [],
    delayAttributions: [],
    qualityAttributions: []
  });
  assert.equal(result.complete, false);
  assert.equal(result.totalScore, null);
  assert.ok(result.missing.includes("onTimeEligibleJobs"));
  assert.ok(result.missing.includes("qualityEligibleJobs"));
});

test("employee-related delay and quality attributions are evaluated per employee, not divided", () => {
  const jobs = ["job-1", "job-2"];
  const oneEmployee = engine.weightedJobRate(jobs, [
    { jobId: "job-1", weight: 1, approved: true }
  ], { requireApproved: true });
  const secondEmployee = engine.weightedJobRate(jobs, [
    { jobId: "job-1", weight: 1, approved: true }
  ], { requireApproved: true });
  assert.equal(oneEmployee.rate, 50);
  assert.equal(secondEmployee.rate, 50);
});

test("delay and quality score boundaries follow the agreed 0, below-50, 50-to-75, above-75 bands", () => {
  const jobs = ["j1", "j2", "j3", "j4"];
  function issuePoints(weightedCount) {
    const attributions = jobs.slice(0, weightedCount).map(jobId => ({
      jobId, weight: 1, approved: true, verified: true
    }));
    const attendance = engine.calculateAttendance({ year: 2027, month: 1, lateArrivals: 0 });
    const result = engine.calculateMonthlyScore({
      hoursSold: 100,
      actualHoursWorked: 100,
      availableHours: 176,
      attendance,
      eligibleJobs: jobs,
      delayAttributions: attributions,
      qualityAttributions: attributions
    });
    return result;
  }
  assert.equal(issuePoints(0).points.onTime, 20);
  assert.equal(issuePoints(1).points.onTime, 10);
  assert.equal(issuePoints(2).points.onTime, 5);
  assert.equal(issuePoints(3).points.onTime, 5);
  assert.equal(engine.weightedJobRate(jobs, jobs.map(jobId => ({jobId, weight: 1, approved: true})), {requireApproved:true}).rate, 100);
  const full = issuePoints(4);
  assert.equal(full.points.onTime, 0);
  assert.equal(full.points.quality, 0);
});

test("attendance scoring changes at the 50 percent issue-rate boundary", () => {
  const jobs = ["j1"];
  const attendance = rate => ({
    scheduledWorkingDays: 10,
    attendanceIssueRate: rate,
    hoursAttended: 80
  });
  const base = rate => engine.calculateMonthlyScore({
    hoursSold: 100, actualHoursWorked: 80, availableHours: 176,
    attendance: attendance(rate), eligibleJobs: jobs,
    delayAttributions: [], qualityAttributions: []
  }).points.attendance;
  assert.equal(base(0), 10);
  assert.equal(base(49.99), 5);
  assert.equal(base(50), 0);
  assert.equal(base(100), 0);
});

test("Hours Sold threshold boundaries are inclusive at 70 and 120", () => {
  const attendance = engine.calculateAttendance({ year: 2027, month: 1, lateArrivals: 0 });
  const score = value => engine.calculateMonthlyScore({
    hoursSold: value, actualHoursWorked: 100, availableHours: 176,
    attendance, eligibleJobs: ["j1"],
    delayAttributions: [], qualityAttributions: []
  }).points.hoursSold;
  assert.equal(score(69.99), 10);
  assert.equal(score(70), 15);
  assert.equal(score(119.99), 15);
  assert.equal(score(120), 20);
});

test("late-arrival count cannot exceed scheduled working days", () => {
  assert.throws(() => engine.calculateAttendance({
    year: 2027, month: 1, offDates: [], approvedLeaveDates: [],
    unauthorizedAbsenceDates: [], lateArrivals: 32
  }), /cannot exceed scheduled working days/);
});

test("weighted attribution accepts job record IDs and source vehicle IDs", () => {
  const result = engine.weightedJobRate(
    ["vehicle-1", "vehicle-2"],
    [
      { sourceVehicleId: "vehicle-1", weight: 1, verified: true, approved: true },
      { jobRecordId: "vehicle-2", weight: 0.5, verified: true, approved: true }
    ],
    { requireVerified: true, requireApproved: true }
  );
  assert.equal(result.eligibleJobs, 2);
  assert.equal(result.weightedJobs, 1.5);
  assert.equal(result.rate, 75);
});

test("Available Hours is recorded separately and never changes the three KPI denominators", () => {
  const attendance = {
    scheduledWorkingDays: 20,
    attendanceIssueRate: 0,
    hoursAttended: 200
  };
  const calculate = availableHours => engine.calculateMonthlyScore({
    hoursSold: 80,
    actualHoursWorked: 100,
    availableHours,
    attendance,
    eligibleJobs: ["job-1"],
    delayAttributions: [],
    qualityAttributions: []
  });
  const lowAvailability = calculate(100);
  const highAvailability = calculate(500);
  assert.equal(lowAvailability.complete, true);
  assert.deepEqual(
    {
      efficiency: lowAvailability.metrics.efficiency,
      utilisation: lowAvailability.metrics.utilisation,
      productivity: lowAvailability.metrics.productivity,
      points: lowAvailability.points
    },
    {
      efficiency: highAvailability.metrics.efficiency,
      utilisation: highAvailability.metrics.utilisation,
      productivity: highAvailability.metrics.productivity,
      points: highAvailability.points
    }
  );
  assert.equal(lowAvailability.metrics.efficiency, 80);
  assert.equal(lowAvailability.metrics.utilisation, 50);
  assert.equal(lowAvailability.metrics.productivity, 40);
});

test("delivery and quality issue scoring includes exact 50 and 75 percent boundaries", () => {
  const jobs = Array.from({ length: 200 }, (_, index) => "boundary-job-" + index);
  const resultAt = weightedCount => {
    const attributions = jobs.slice(0, Math.floor(weightedCount)).map(jobId => ({
      jobId, weight: 1, verified: true, approved: true
    }));
    if (weightedCount % 1) {
      attributions.push({
        jobId: jobs[Math.floor(weightedCount)],
        weight: 0.5,
        verified: true,
        approved: true
      });
    }
    const attendance = {
      scheduledWorkingDays: 20,
      attendanceIssueRate: 0,
      hoursAttended: 160
    };
    return engine.calculateMonthlyScore({
      hoursSold: 120,
      actualHoursWorked: 160,
      availableHours: 176,
      attendance,
      eligibleJobs: jobs,
      delayAttributions: attributions,
      qualityAttributions: attributions
    });
  };
  assert.equal(resultAt(99).metrics.onTime.rate, 49.5);
  assert.equal(resultAt(99).points.onTime, 10);
  assert.equal(resultAt(100).metrics.onTime.rate, 50);
  assert.equal(resultAt(100).points.onTime, 5);
  assert.equal(resultAt(150).metrics.quality.rate, 75);
  assert.equal(resultAt(150).points.quality, 5);
  assert.equal(resultAt(151).metrics.quality.rate, 75.5);
  assert.equal(resultAt(151).points.quality, 0);
});

test("February attendance counts leap days and ignores dates outside the selected month", () => {
  const result = engine.calculateAttendance({
    year: 2028,
    month: 2,
    offDates: ["2028-02-01", "2028-02-01", "2028-03-01"],
    approvedLeaveDates: ["2028-02-02"],
    unauthorizedAbsenceDates: ["2028-02-03", "2028-01-31"],
    lateArrivals: 0
  });
  assert.equal(result.daysInMonth, 29);
  assert.equal(result.scheduledWorkingDays, 27);
  assert.equal(result.unauthorizedAbsenceDays, 1);
  assert.equal(result.attendedDays, 26);
  assert.equal(result.hoursAttended, 208);
});
