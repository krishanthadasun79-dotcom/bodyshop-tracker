"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const profiles = require("../profile-model.js");

test("roster groups one employee across multiple job categories", () => {
  const roster = profiles.collectRosterEmployees({
    "Technicians": ["Chamindu", "Sathya"],
    "Panel beaters": ["Chathuranga"],
    "Painters": ["Sathya"],
    "Detailers": ["Vinodha", "Vinodhan", "Thiraj"],
    "Tire change & Wheel alignment": ["Thiraj"]
  });
  const sathya = roster.find(x => x.rosterName === "Sathya");
  assert.deepEqual(sathya.jobCategories.sort(), ["painter", "technician"]);
  assert.equal(roster.filter(x => x.rosterName === "Vinodhan").length, 1);
  assert.equal(roster.filter(x => x.rosterName === "Thiraj").length, 1);
  assert.deepEqual(roster.find(x => x.rosterName === "Thiraj").jobCategories, ["tirealignment"]);
});

test("legacy identity aliases resolve to the current employee identity", () => {
  assert.equal(profiles.canonicalWorkerKey("detailer", "Vinodha"), "detailer|vinodhan");
  assert.equal(profiles.canonicalWorkerKey("detailer", "Thiraj"), "tirealignment|thiraj");
});

test("experience increments only after the annual reference-date anniversary", () => {
  assert.equal(profiles.calculateCompletedExperienceYears(5, "2020-06-15", "2027-06-14"), 11);
  assert.equal(profiles.calculateCompletedExperienceYears(5, "2020-06-15", "2027-06-15"), 12);
});

test("profile validation requires unique company employee number and explicit wall visibility", () => {
  const profile = {
    employeeId: "employee-1",
    employeeNumber: "A-104",
    name: "Sathya",
    jobCategories: ["detailer"],
    experienceBaseYears: 4,
    experienceReferenceDate: "2022-01-01",
    wallVisibility: true,
    animationUrl: "/employee-media/employee-104.mp4",
    identityKeys: ["detailer|Sathya"]
  };
  assert.equal(profiles.validateProfile(profile, []).valid, true);
  assert.equal(profiles.validAnimationPath("/employee-media/employee-104.mp4"), true);
  assert.equal(profiles.validAnimationPath("https://example.com/employee.mp4"), false);
  assert.equal(profiles.validAnimationPath("javascript:alert(1)"), false);
  const duplicate = profiles.validateProfile(profile, [
    { employeeId: "employee-2", employeeNumber: "a-104" }
  ]);
  assert.equal(duplicate.valid, false);
  assert.ok(duplicate.errors.some(x => x.includes("already assigned")));
});

test("profile record keeps permanent ID and only approved profile fields", () => {
  const record = profiles.makeProfileRecord({
    employeeNumber: "A-104",
    name: "Sathya",
    jobCategories: ["detailer", "painter"],
    experienceBaseYears: 4,
    experienceReferenceDate: "2022-01-01",
    photoUrl: "",
    wallVisibility: false,
    animationUrl: "/employee-media/sathya-gold.mp4",
    identityKeys: ["detailer|Sathya"]
  }, "employee-permanent-1", "2027-01-01T00:00:00.000Z");
  assert.equal(record.employeeId, "employee-permanent-1");
  assert.equal(record.wallVisibility, false);
  assert.equal(record.photoDocumentId, null);
  assert.equal(record.animationUrl, "/employee-media/sathya-gold.mp4");
  assert.equal("dateOfBirth" in record, false);
  assert.equal("employmentStatus" in record, false);
});

test("management-defined categories can be assigned without changing the Tracker role map", () => {
  const profile = {
    employeeId: "employee-custom-1",
    employeeNumber: "A-205",
    name: "Nimal",
    jobCategories: ["technician", "mechanicaltechnician"],
    experienceBaseYears: 2,
    experienceReferenceDate: "2024-01-01",
    wallVisibility: true,
    identityKeys: ["technician|Nimal"]
  };
  const allowed = ["technician", "panelbeater", "painter", "detailer", "tirealignment", "mechanicaltechnician"];
  assert.equal(profiles.validateProfile(profile, [], allowed).valid, true);
  assert.equal(profiles.validateProfile({ ...profile, jobCategories: ["unknowncategory"] }, [], allowed).valid, false);
  assert.equal(profiles.ROLE_MAP["Technicians"], "technician");
  assert.equal(profiles.canonicalWorkerKey("technician", "Nimal"), "technician|nimal");
});
