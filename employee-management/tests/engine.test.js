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
