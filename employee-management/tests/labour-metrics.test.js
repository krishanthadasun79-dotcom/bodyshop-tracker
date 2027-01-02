"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const engine = require("../engine.js");

function calculate(overrides = {}) {
  const input = {
    hoursSold: 100,
    actualHoursWorked: 100,
    availableHours: 176,
    attendance: {
      scheduledWorkingDays: 20,
      attendedDays: 20,
      hoursAttended: 100,
      attendanceIssueRate: 0
    },
    eligibleJobs: ["job-1"],
    delayAttributions: [],
    qualityAttributions: [],
    ...overrides
  };
  return engine.calculateMonthlyScore(input);
}

test("Efficiency thresholds are exact at 50, 75 and 100 percent", () => {
  const points = ratio => calculate({ hoursSold: ratio, actualHoursWorked: 100 }).points.efficiency;
  assert.equal(points(49.99), 0);
  assert.equal(points(50), 3);
  assert.equal(points(74.99), 3);
  assert.equal(points(75), 5);
  assert.equal(points(99.99), 5);
  assert.equal(points(100), 10);
});

test("Utilisation thresholds are exact at 50 and 85 percent", () => {
  const points = ratio => calculate({
    hoursSold: 100,
    actualHoursWorked: ratio,
    attendance: { scheduledWorkingDays: 20, attendedDays: 20, hoursAttended: 100, attendanceIssueRate: 0 }
  }).points.utilisation;
  assert.equal(points(49.99), 0);
  assert.equal(points(50), 5);
  assert.equal(points(84.99), 5);
  assert.equal(points(85), 10);
});

test("Productivity thresholds are exact at 50, 75 and 100 percent", () => {
  const points = ratio => calculate({
    hoursSold: ratio,
    actualHoursWorked: 100,
    attendance: { scheduledWorkingDays: 20, attendedDays: 20, hoursAttended: 100, attendanceIssueRate: 0 }
  }).points.productivity;
  assert.equal(points(49.99), 0);
  assert.equal(points(50), 3);
  assert.equal(points(74.99), 3);
  assert.equal(points(75), 5);
  assert.equal(points(99.99), 5);
  assert.equal(points(100), 10);
});

test("Available Hours is recorded but never used as a denominator for the three labour ratios", () => {
  const lowAvailable = calculate({ availableHours: 1 });
  const highAvailable = calculate({ availableHours: 10000 });
  for (const metric of ["efficiency", "utilisation", "productivity"]) {
    assert.equal(lowAvailable.metrics[metric], highAvailable.metrics[metric]);
    assert.equal(lowAvailable.points[metric], highAvailable.points[metric]);
  }
  assert.equal(lowAvailable.metrics.efficiency, 100);
  assert.equal(lowAvailable.metrics.utilisation, 100);
  assert.equal(lowAvailable.metrics.productivity, 100);
});

test("zero actual hours or zero attended hours leave dependent measures incomplete", () => {
  const noActualHours = calculate({ actualHoursWorked: 0 });
  assert.equal(noActualHours.metrics.efficiency, undefined);
  assert.ok(noActualHours.missing.includes("efficiencyDenominator"));
  assert.equal(noActualHours.metrics.utilisation, 0);
  assert.equal(noActualHours.points.utilisation, 0);

  const noAttendedHours = calculate({
    attendance: { scheduledWorkingDays: 20, attendedDays: 0, hoursAttended: 0, attendanceIssueRate: 0 }
  });
  assert.ok(noAttendedHours.missing.includes("utilisationDenominator"));
  assert.ok(noAttendedHours.missing.includes("productivityDenominator"));
});
