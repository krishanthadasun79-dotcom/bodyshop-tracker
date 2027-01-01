(function (root) {
  "use strict";

  const DEFAULT_WEIGHTS = Object.freeze({
    hoursSold: 20,
    efficiency: 10,
    utilisation: 10,
    productivity: 10,
    attendance: 10,
    onTime: 20,
    quality: 20
  });

  const REQUIRED_KEYS = Object.keys(DEFAULT_WEIGHTS);

  function finiteNumber(value) {
    return typeof value === "number" && Number.isFinite(value);
  }

  function nonNegativeNumber(value, label) {
    if (!finiteNumber(value) || value < 0) {
      throw new TypeError(label + " must be a finite, non-negative number.");
    }
    return value;
  }

  function round(value, places) {
    const factor = Math.pow(10, places == null ? 2 : places);
    return Math.round((value + Number.EPSILON) * factor) / factor;
  }

  function validateWeights(weights) {
    const candidate = Object.assign({}, DEFAULT_WEIGHTS, weights || {});
    const keys = Object.keys(candidate);
    if (keys.length !== REQUIRED_KEYS.length ||
        REQUIRED_KEYS.some(function (key) {
          return !Object.prototype.hasOwnProperty.call(candidate, key);
        })) {
      throw new TypeError("Scoring weights must contain exactly the seven configured measures.");
    }
    let total = 0;
    REQUIRED_KEYS.forEach(function (key) {
      nonNegativeNumber(candidate[key], "Weight " + key);
      total += candidate[key];
    });
    if (round(total, 4) !== 100) {
      throw new RangeError("Scoring weights must total exactly 100.");
    }
    return candidate;
  }

  function monthDateSet(values, year, month) {
    const prefix = String(year).padStart(4, "0") + "-" + String(month).padStart(2, "0") + "-";
    const daysInMonth = new Date(year, month, 0).getDate();
    return new Set((Array.isArray(values) ? values : []).filter(function (value) {
      if (typeof value !== "string" || !value.startsWith(prefix)) return false;
      const day = Number(value.slice(8, 10));
      return Number.isInteger(day) && day >= 1 && day <= daysInMonth;
    }));
  }

  function calculateAttendance(input) {
    const year = input.year;
    const month = input.month;
    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
      throw new TypeError("Attendance requires a valid year and month (1–12).");
    }
    const daysInMonth = new Date(year, month, 0).getDate();
    const off = monthDateSet(input.offDates, year, month);
    const leave = monthDateSet(input.approvedLeaveDates, year, month);
    const unauthorized = monthDateSet(input.unauthorizedAbsenceDates, year, month);

    const scheduledExclusions = new Set([...off, ...leave]);
    const scheduledWorkingDays = daysInMonth - scheduledExclusions.size;
    const unauthorizedScheduled = [...unauthorized].filter(function (date) {
      return !scheduledExclusions.has(date);
    }).length;
    const attendedDays = scheduledWorkingDays - unauthorizedScheduled;
    const standardDailyHours = input.standardDailyHours == null ? 8 : input.standardDailyHours;
    nonNegativeNumber(standardDailyHours, "Standard daily hours");
    const lateArrivals = input.lateArrivals == null ? 0 : input.lateArrivals;
    nonNegativeNumber(lateArrivals, "Late arrivals");
    if (!Number.isInteger(lateArrivals)) {
      throw new TypeError("Late arrivals must be a whole-number count.");
    }
    if (lateArrivals > scheduledWorkingDays) {
      throw new RangeError("Late arrivals cannot exceed scheduled working days.");
    }

    const issueRate = scheduledWorkingDays > 0
      ? round((lateArrivals + unauthorizedScheduled) / scheduledWorkingDays * 100)
      : null;

    return {
      year: year,
      month: month,
      daysInMonth: daysInMonth,
      offDays: off.size,
      approvedLeaveDays: leave.size,
      scheduledWorkingDays: scheduledWorkingDays,
      unauthorizedAbsenceDays: unauthorizedScheduled,
      attendedDays: attendedDays,
      standardDailyHours: standardDailyHours,
      hoursAttended: round(attendedDays * standardDailyHours),
      lateArrivals: lateArrivals,
      attendanceIssueCount: lateArrivals + unauthorizedScheduled,
      attendanceIssueRate: issueRate
    };
  }

  function scoreHoursSold(value, maxPoints) {
    if (value >= 120) return maxPoints;
    if (value >= 70) return round(maxPoints * 0.75);
    return round(maxPoints * 0.5);
  }

  function scoreEfficiencyLike(value, maxPoints) {
    if (value >= 100) return maxPoints;
    if (value >= 75) return round(maxPoints * 0.5);
    if (value >= 50) return round(maxPoints * 0.3);
    return 0;
  }

  function scoreUtilisation(value, maxPoints) {
    if (value >= 85) return maxPoints;
    if (value >= 50) return round(maxPoints * 0.5);
    return 0;
  }

  function scoreAttendance(issueRate, maxPoints) {
    if (issueRate === 0) return maxPoints;
    if (issueRate < 50) return round(maxPoints * 0.5);
    return 0;
  }

  function scoreIssueRate(issueRate, maxPoints) {
    if (issueRate === 0) return maxPoints;
    if (issueRate < 50) return round(maxPoints * 0.5);
    if (issueRate <= 75) return round(maxPoints * 0.25);
    return 0;
  }

  function weightedJobRate(eligibleJobs, attributions, options) {
    const opts = options || {};
    const ids = new Set((Array.isArray(eligibleJobs) ? eligibleJobs : []).map(function (job) {
      return typeof job === "string" ? job : job && job.id;
    }).filter(function (id) { return typeof id === "string" && id.length > 0; }));

    if (ids.size === 0) {
      return { eligibleJobs: 0, weightedJobs: 0, rate: null };
    }

    const byJob = new Map();
    (Array.isArray(attributions) ? attributions : []).forEach(function (item) {
      if (!item) return;
      const jobId = item.jobId || item.jobRecordId || item.sourceVehicleId;
      if (!ids.has(jobId)) return;
      if (opts.requireVerified && item.verified !== true) return;
      if (opts.requireApproved && item.approved !== true) return;
      const weight = item.weight;
      if (weight !== 0 && weight !== 0.5 && weight !== 1) return;
      byJob.set(jobId, Math.max(byJob.get(jobId) || 0, weight));
    });

    let weightedJobs = 0;
    byJob.forEach(function (weight) { weightedJobs += weight; });
    return {
      eligibleJobs: ids.size,
      weightedJobs: round(weightedJobs),
      rate: round(weightedJobs / ids.size * 100)
    };
  }

  function calculateMonthlyScore(input) {
    const weights = validateWeights(input.weights);
    const missing = [];
    const metrics = {};
    const points = {};

    const hoursSoldValid = finiteNumber(input.hoursSold) && input.hoursSold >= 0;
    const actualHoursValid = finiteNumber(input.actualHoursWorked) && input.actualHoursWorked >= 0;
    const availableHoursValid = finiteNumber(input.availableHours) && input.availableHours >= 0;

    if (!hoursSoldValid) missing.push("hoursSold");
    if (!actualHoursValid) missing.push("actualHoursWorked");
    if (!availableHoursValid) missing.push("availableHours");

    if (hoursSoldValid) {
      metrics.hoursSold = input.hoursSold;
      points.hoursSold = scoreHoursSold(input.hoursSold, weights.hoursSold);
    }

    if (actualHoursValid && input.actualHoursWorked > 0 && hoursSoldValid) {
      metrics.efficiency = round(input.hoursSold / input.actualHoursWorked * 100);
      points.efficiency = scoreEfficiencyLike(metrics.efficiency, weights.efficiency);
    } else {
      missing.push("efficiencyDenominator");
    }

    const attendance = input.attendance || {};
    const hoursAttended = finiteNumber(attendance.hoursAttended) ? attendance.hoursAttended : null;
    if (actualHoursValid && hoursAttended !== null && hoursAttended > 0) {
      metrics.utilisation = round(input.actualHoursWorked / hoursAttended * 100);
      points.utilisation = scoreUtilisation(metrics.utilisation, weights.utilisation);
    } else {
      missing.push("utilisationDenominator");
    }

    if (hoursSoldValid && hoursAttended !== null && hoursAttended > 0) {
      metrics.productivity = round(input.hoursSold / hoursAttended * 100);
      points.productivity = scoreEfficiencyLike(metrics.productivity, weights.productivity);
    } else {
      missing.push("productivityDenominator");
    }

    if (attendance && finiteNumber(attendance.attendanceIssueRate) && attendance.scheduledWorkingDays > 0) {
      metrics.attendanceIssueRate = attendance.attendanceIssueRate;
      points.attendance = scoreAttendance(metrics.attendanceIssueRate, weights.attendance);
    } else {
      missing.push("attendanceDenominator");
    }

    const onTime = weightedJobRate(input.eligibleJobs, input.delayAttributions, { requireApproved: true });
    metrics.onTime = onTime;
    if (onTime.rate !== null) points.onTime = scoreIssueRate(onTime.rate, weights.onTime);
    else missing.push("onTimeEligibleJobs");

    const quality = weightedJobRate(input.eligibleJobs, input.qualityAttributions, {
      requireVerified: true,
      requireApproved: true
    });
    metrics.quality = quality;
    if (quality.rate !== null) points.quality = scoreIssueRate(quality.rate, weights.quality);
    else missing.push("qualityEligibleJobs");

    const complete = missing.length === 0 &&
      REQUIRED_KEYS.every(function (key) { return finiteNumber(points[key]); });
    const totalScore = complete
      ? round(REQUIRED_KEYS.reduce(function (sum, key) { return sum + points[key]; }, 0))
      : null;

    return {
      complete: complete,
      missing: [...new Set(missing)],
      weights: weights,
      metrics: metrics,
      points: points,
      totalScore: totalScore,
      attendance: attendance
    };
  }

  function classifyResponsibility(classification) {
    const value = String(classification || "").toLowerCase();
    if (value === "employee" || value === "employee-related" || value === "employee_workmanship") return 1;
    if (value === "mixed" || value === "employee-external-mixed") return 0.5;
    if (value === "external" || value === "external-only") return 0;
    throw new TypeError("Responsibility must be employee-related, mixed, or external-only.");
  }

  const api = Object.freeze({
    DEFAULT_WEIGHTS: DEFAULT_WEIGHTS,
    validateWeights: validateWeights,
    calculateAttendance: calculateAttendance,
    weightedJobRate: weightedJobRate,
    calculateMonthlyScore: calculateMonthlyScore,
    classifyResponsibility: classifyResponsibility
  });

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmployeeManagementEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
