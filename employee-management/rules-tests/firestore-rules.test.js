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
import { doc, getDoc, setDoc, deleteDoc, writeBatch, updateDoc } from "firebase/firestore";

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


function qualityIssue(issueId, overrides = {}) {
  return {
    sourceVehicleId: "vehicle-1",
    jobCardNumber: "JC-1001",
    registration: "ABC-1234",
    originalDeliveryDate: "2026-12-15",
    reportedAt: "2027-01-02",
    concernDate: "2027-01-01",
    reporterName: "Front Desk",
    source: "Customer",
    description: "Paint finish concern",
    issueCategory: "Paint",
    severity: "Medium",
    reworkRequired: true,
    status: "Pending verification",
    createdAt: "2027-01-02T05:00:00.000Z",
    createdBy: frontDeskUid,
    updatedAt: "2027-01-02T05:00:00.000Z",
    updatedBy: frontDeskUid,
    lastAuditId: `audit-${issueId}`,
    ...overrides
  };
}

function qualityAudit(issueId, issue) {
  return {
    targetCollection: "employeeQualityIssues",
    targetId: issueId,
    action: "quality-issue-created",
    actorUid: frontDeskUid,
    actorName: "Front Desk",
    timestamp: "2027-01-02T05:00:00.000Z",
    before: null,
    after: issue
  };
}

test("Front Desk can create a pending quality issue with its audit in one batch", async () => {
  const db = testEnv.authenticatedContext(frontDeskUid).firestore();
  const issueId = "frontdesk-issue-1";
  const issue = qualityIssue(issueId);
  const batch = writeBatch(db);

  batch.set(doc(db, "employeeQualityIssues", issueId), issue);
  batch.set(doc(db, "employeeAuditLogs", issue.lastAuditId), qualityAudit(issueId, issue));

  await assertSucceeds(batch.commit());
});

test("Front Desk cannot create a quality issue already marked verified", async () => {
  const db = testEnv.authenticatedContext(frontDeskUid).firestore();
  const issueId = "frontdesk-verified-issue";
  const issue = qualityIssue(issueId, { status: "Verified" });
  const batch = writeBatch(db);

  batch.set(doc(db, "employeeQualityIssues", issueId), issue);
  batch.set(doc(db, "employeeAuditLogs", issue.lastAuditId), qualityAudit(issueId, issue));

  await assertFails(batch.commit());
});

test("Front Desk cannot edit a quality issue after management verification", async () => {
  const issueId = "verified-issue";
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "employeeQualityIssues", issueId), {
      ...qualityIssue(issueId),
      status: "Verified",
      verifiedBy: "owner-uid"
    });
  });

  const db = testEnv.authenticatedContext(frontDeskUid).firestore();
  await assertFails(updateDoc(doc(db, "employeeQualityIssues", issueId), {
    description: "Changed after verification",
    updatedBy: frontDeskUid,
    updatedAt: "2027-01-02T06:00:00.000Z",
    lastAuditId: "audit-after-verification"
  }));
});

test("management cannot delete quality issue or audit history", async () => {
  const issueId = "immutable-history-issue";
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, "employeeQualityIssues", issueId), qualityIssue(issueId));
    await setDoc(doc(db, "employeeAuditLogs", "immutable-audit"), {
      targetCollection: "employeeQualityIssues",
      targetId: issueId,
      action: "quality-issue-created",
      actorUid: "owner-uid",
      actorName: "Management",
      timestamp: "2027-01-02T05:00:00.000Z"
    });
  });

  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();

  await assertFails(deleteDoc(doc(db, "employeeQualityIssues", issueId)));
  await assertFails(deleteDoc(doc(db, "employeeAuditLogs", "immutable-audit")));
});


test("management cannot create a new performance record after its month is approved", async () => {
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "employeeMonthlyCycles", "2026-12"), {
      status: "Approved"
    });
  });

  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  const performanceId = "employee-1_2026-12";
  const auditId = "audit-performance-closed-month";
  const batch = writeBatch(db);

  batch.set(doc(db, "employeeMonthlyPerformance", performanceId), {
    employeeId: "employee-1",
    performanceMonth: "2026-12",
    status: "Pending Inputs",
    lastAuditId: auditId
  });
  batch.set(doc(db, "employeeAuditLogs", auditId), {
    targetCollection: "employeeMonthlyPerformance",
    targetId: performanceId,
    action: "monthly-performance-calculated",
    actorUid: "owner-uid",
    actorName: "Management",
    timestamp: "2027-01-02T05:00:00.000Z"
  });

  await assertFails(batch.commit());
});

test("management can create a performance record while its month remains editable", async () => {
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  const performanceId = "employee-1_2027-01";
  const auditId = "audit-performance-open-month";
  const batch = writeBatch(db);

  batch.set(doc(db, "employeeMonthlyPerformance", performanceId), {
    employeeId: "employee-1",
    performanceMonth: "2027-01",
    status: "Pending Inputs",
    lastAuditId: auditId
  });
  batch.set(doc(db, "employeeAuditLogs", auditId), {
    targetCollection: "employeeMonthlyPerformance",
    targetId: performanceId,
    action: "monthly-performance-calculated",
    actorUid: "owner-uid",
    actorName: "Management",
    timestamp: "2027-01-02T05:00:00.000Z"
  });

  await assertSucceeds(batch.commit());
});


async function seedApprovedCycle(monthId) {
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "employeeMonthlyCycles", monthId), {
      performanceMonth: monthId,
      status: "Approved",
      weightsSnapshot: { hoursSold: 20, efficiency: 10 },
      standardDailyHoursSnapshot: 8,
      approvedAt: "2027-01-02T05:00:00.000Z",
      approvedBy: "owner-uid",
      goldWinner: "employee-1",
      silverWinner: "employee-2",
      approvedRanking: [],
      createdAt: "2027-01-01T05:00:00.000Z",
      createdBy: "owner-uid"
    });
  });
}

function ownerAudit(targetId, auditId, action, after) {
  return {
    targetCollection: "employeeMonthlyCycles",
    targetId,
    action,
    actorUid: "owner-uid",
    actorName: "Management",
    timestamp: "2027-01-02T06:00:00.000Z",
    before: null,
    after
  };
}

test("publishing an approved cycle may change publication metadata only", async () => {
  const monthId = "2026-11";
  await seedApprovedCycle(monthId);
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  const auditId = "audit-cycle-published";
  const update = {
    status: "Published",
    publishedAt: "2027-01-02T06:00:00.000Z",
    publishedBy: "owner-uid",
    updatedAt: "2027-01-02T06:00:00.000Z",
    updatedBy: "owner-uid",
    lastAuditId: auditId
  };
  const batch = writeBatch(db);
  batch.update(doc(db, "employeeMonthlyCycles", monthId), update);
  batch.set(doc(db, "employeeAuditLogs", auditId),
    ownerAudit(monthId, auditId, "monthly-cycle-published", update));

  await assertSucceeds(batch.commit());
});

test("publishing an approved cycle cannot alter its scoring snapshot", async () => {
  const monthId = "2026-10";
  await seedApprovedCycle(monthId);
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  const auditId = "audit-cycle-tamper";
  const update = {
    status: "Published",
    publishedAt: "2027-01-02T06:00:00.000Z",
    publishedBy: "owner-uid",
    updatedAt: "2027-01-02T06:00:00.000Z",
    updatedBy: "owner-uid",
    lastAuditId: auditId,
    weightsSnapshot: { hoursSold: 100 }
  };
  const batch = writeBatch(db);
  batch.update(doc(db, "employeeMonthlyCycles", monthId), update);
  batch.set(doc(db, "employeeAuditLogs", auditId),
    ownerAudit(monthId, auditId, "monthly-cycle-published", update));

  await assertFails(batch.commit());
});
