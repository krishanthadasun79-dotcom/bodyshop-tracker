(function (root) {
  "use strict";

  const ROLE_MAP = Object.freeze({
    "Technicians": "technician",
    "Panel beaters": "panelbeater",
    "Painters": "painter",
    "Detailers": "detailer",
    "Tire change & Wheel alignment": "tirealignment"
  });
  const ALIASES = Object.freeze({
    "detailer|vinodha": "detailer|vinodhan",
    "detailer|thiraj": "tirealignment|thiraj"
  });
  const VALID_CATEGORIES = Object.freeze(Object.values(ROLE_MAP));

  function clean(value) {
    return String(value == null ? "" : value).trim().replace(/\s+/g, " ");
  }

  function normaliseName(value) {
    return clean(value).toLocaleLowerCase("en");
  }

  function normaliseEmployeeNumber(value) {
    return clean(value).toLocaleLowerCase("en");
  }

  function employeeNumberDocumentId(value) {
    const key = normaliseEmployeeNumber(value);
    if (!key) throw new TypeError("Company employee number is required.");
    return encodeURIComponent(key);
  }

  function canonicalWorkerKey(role, name) {
    const key = clean(role).toLocaleLowerCase("en") + "|" + normaliseName(name);
    return ALIASES[key] || key;
  }

  function collectRosterEmployees(workers) {
    const grouped = new Map();
    Object.keys(ROLE_MAP).forEach(function (roleLabel) {
      const roleKey = ROLE_MAP[roleLabel];
      const names = Array.isArray(workers && workers[roleLabel]) ? workers[roleLabel] : [];
      names.forEach(function (rawName) {
        const name = clean(rawName);
        if (!name) return;
        const identityKey = canonicalWorkerKey(roleKey, name);
        const personKey = identityKey.split("|")[1];
        const canonicalName = personKey
          .replace(/\b\w/g, function (letter) { return letter.toUpperCase(); });
        if (!grouped.has(personKey)) {
          grouped.set(personKey, {
            rosterName: canonicalName,
            identityKeys: new Set(),
            jobCategories: new Set()
          });
        }
        const entry = grouped.get(personKey);
        entry.identityKeys.add(roleKey + "|" + name);
        entry.jobCategories.add(identityKey.split("|")[0]);
      });
    });
    return Array.from(grouped.entries()).map(function (pair) {
      return {
        identityKey: pair[0],
        rosterName: pair[1].rosterName,
        identityKeys: Array.from(pair[1].identityKeys).sort(),
        jobCategories: Array.from(pair[1].jobCategories).sort()
      };
    }).sort(function (a, b) {
      return a.rosterName.localeCompare(b.rosterName);
    });
  }

  function validISODate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + "T12:00:00Z");
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }

  function calculateCompletedExperienceYears(baseYears, referenceDate, asOfDate) {
    if (!Number.isInteger(baseYears) || baseYears < 0) {
      throw new TypeError("Completed experience years must be a non-negative whole number.");
    }
    if (!validISODate(referenceDate) || !validISODate(asOfDate)) {
      throw new TypeError("Experience reference date and calculation date must be valid YYYY-MM-DD dates.");
    }
    if (referenceDate > asOfDate) {
      throw new RangeError("Experience reference date cannot be in the future.");
    }
    const ref = new Date(referenceDate + "T12:00:00Z");
    const asOf = new Date(asOfDate + "T12:00:00Z");
    let anniversaries = asOf.getUTCFullYear() - ref.getUTCFullYear();
    const anniversaryThisYear = new Date(Date.UTC(
      asOf.getUTCFullYear(),
      ref.getUTCMonth(),
      ref.getUTCDate(),
      12
    ));
    if (asOf < anniversaryThisYear) anniversaries -= 1;
    return baseYears + Math.max(0, anniversaries);
  }

  function validAnimationPath(value) {
    const path = clean(value);
    return !path || /^\/employee-media\/[A-Za-z0-9][A-Za-z0-9._-]*\.mp4$/i.test(path);
  }

  function validateProfile(profile, existingProfiles, allowedCategories) {
    const errors = [];
    const data = profile || {};
    const employeeNumber = clean(data.employeeNumber);
    const name = clean(data.name);
    const categories = Array.isArray(data.jobCategories)
      ? Array.from(new Set(data.jobCategories))
      : [];
    const existing = Array.isArray(existingProfiles) ? existingProfiles : [];
    const allowed = Array.isArray(allowedCategories) && allowedCategories.length
      ? Array.from(new Set(allowedCategories.map(clean).filter(Boolean)))
      : VALID_CATEGORIES;

    if (!employeeNumber) errors.push("Company employee number is required.");
    if (!name) errors.push("Employee name is required.");
    if (!categories.length) errors.push("Select at least one job category.");
    categories.forEach(function (category) {
      if (!allowed.includes(category) && !VALID_CATEGORIES.includes(category)) errors.push("Invalid job category: " + category);
    });
    if (!Number.isInteger(data.experienceBaseYears) || data.experienceBaseYears < 0) {
      errors.push("Completed experience years must be a non-negative whole number.");
    }
    if (!validISODate(data.experienceReferenceDate)) {
      errors.push("Experience reference date must be a valid YYYY-MM-DD date.");
    }
    if (!validAnimationPath(data.animationUrl)) {
      errors.push("Award animation must be a site-hosted MP4 path under /employee-media/.");
    }
    if (data.wallVisibility !== true && data.wallVisibility !== false) {
      errors.push("Wall visibility must be explicitly enabled or disabled.");
    }
    if (data.identityKeys != null && (!Array.isArray(data.identityKeys) ||
        data.identityKeys.some(function (key) { return typeof key !== "string" || !key.includes("|"); }))) {
      errors.push("Roster identity keys must be an array of role|name strings.");
    }
    const duplicate = existing.some(function (item) {
      return item && item.employeeId !== data.employeeId &&
        normaliseEmployeeNumber(item.employeeNumber) === normaliseEmployeeNumber(employeeNumber);
    });
    if (employeeNumber && duplicate) errors.push("Company employee number is already assigned to another profile.");
    return { valid: errors.length === 0, errors: errors };
  }

  function makeProfileRecord(input, employeeId, nowISO) {
    const data = input || {};
    const id = clean(employeeId);
    if (!id) throw new TypeError("A permanent internal employee ID is required.");
    const record = {
      employeeId: id,
      employeeNumber: clean(data.employeeNumber),
      employeeNumberKey: employeeNumberDocumentId(data.employeeNumber),
      name: clean(data.name),
      jobCategories: Array.from(new Set(Array.isArray(data.jobCategories) ? data.jobCategories : [])),
      experienceBaseYears: data.experienceBaseYears,
      experienceReferenceDate: data.experienceReferenceDate,
      photoDocumentId: clean(data.photoDocumentId) || null,
      animationUrl: clean(data.animationUrl) || null,
      wallVisibility: data.wallVisibility === true,
      identityKeys: Array.from(new Set(Array.isArray(data.identityKeys) ? data.identityKeys : [])),
      createdAt: clean(data.createdAt) || nowISO,
      createdBy: clean(data.createdBy) || null,
      updatedAt: nowISO,
      updatedBy: clean(data.updatedBy) || null,
      lastAuditId: clean(data.lastAuditId) || null
    };
    return record;
  }

  const api = Object.freeze({
    ROLE_MAP: ROLE_MAP,
    VALID_CATEGORIES: VALID_CATEGORIES,
    canonicalWorkerKey: canonicalWorkerKey,
    normaliseEmployeeNumber: normaliseEmployeeNumber,
    employeeNumberDocumentId: employeeNumberDocumentId,
    collectRosterEmployees: collectRosterEmployees,
    calculateCompletedExperienceYears: calculateCompletedExperienceYears,
    validateProfile: validateProfile,
    validAnimationPath: validAnimationPath,
    makeProfileRecord: makeProfileRecord
  });

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmployeeManagementProfiles = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
