import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, deleteDoc } from "firebase/firestore";

const here = dirname(fileURLToPath(import.meta.url));
const rules = readFileSync(resolve(here, "../../firestore.rules"), "utf8");
const projectId = "demo-employee-management-rules";
const frontDeskUid = "ICBo0Yowmkghb28ZkKUiSgFlpZl1";

let testEnv;

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { rules }
  });
});

after(async () => {
  await testEnv?.cleanup();
});

test("unauthenticated users cannot read Employee Management profiles", async () => {
  const db = testEnv.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(db, "employeeProfiles", "employee-1")));
});

test("verified owner can read Employee Management profiles", async () => {
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();

  await assertSucceeds(getDoc(doc(db, "employeeProfiles", "employee-1")));
});

test("Front Desk can read quality issues but cannot read employee profiles", async () => {
  const db = testEnv.authenticatedContext(frontDeskUid).firestore();

  await assertSucceeds(getDoc(doc(db, "employeeQualityIssues", "issue-1")));
  await assertFails(getDoc(doc(db, "employeeProfiles", "employee-1")));
});

test("Front Desk cannot write monthly performance records", async () => {
  const db = testEnv.authenticatedContext(frontDeskUid).firestore();

  await assertFails(setDoc(doc(db, "employeeMonthlyPerformance", "employee-1_2027-01"), {
    employeeId: "employee-1",
    performanceMonth: "2027-01",
    lastAuditId: "audit-1"
  }));
});

test("Front Desk cannot access the private Tracker owner document", async () => {
  const db = testEnv.authenticatedContext(frontDeskUid).firestore();

  await assertFails(getDoc(doc(db, "privateTracker", "ownerData")));
});

test("employee profiles cannot be deleted, including by the owner", async () => {
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();

  await assertFails(deleteDoc(doc(db, "employeeProfiles", "employee-1")));
});
