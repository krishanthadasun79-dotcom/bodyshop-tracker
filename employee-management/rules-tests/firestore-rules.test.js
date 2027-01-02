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

test("all five existing Front Desk accounts receive the same restricted Employee Management access", async () => {
  const frontDeskUids = [
    "ICBo0Yowmkghb28ZkKUiSgFlpZl1",
    "zl8nrHOnDpWJf0FJcHW67jZK3ax1",
    "0dvgXu6g4qSncyYGlfbBWz0z7ut1",
    "OCvlNsZm1nXoXwVqmkntsjVcZDv2",
    "5AKQnZQcTAZsJ7HX0rkctDs0Er82"
  ];

  for (const uid of frontDeskUids) {
    const db = testEnv.authenticatedContext(uid).firestore();
    await assertSucceeds(getDoc(doc(db, "employeeQualityIssues", "issue-1")));
    await assertFails(getDoc(doc(db, "employeeProfiles", "employee-1")));
    await assertFails(getDoc(doc(db, "employeeMonthlyPerformance", "employee-1_2027-01")));
    await assertFails(getDoc(doc(db, "employeeAuditLogs", "audit-1")));
    await assertFails(getDoc(doc(db, "privateTracker", "ownerData")));
  }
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

test("Front Desk can create, update and delete its own booking while advancing the shared lock", async () => {
  const db = testEnv.authenticatedContext(frontDeskUid).firestore();
  const bookingId = "frontdesk-booking-own";
  const booking = {
    createdBy: frontDeskUid,
    createdByUsername: "frontdesk1",
    createdAt: new Date("2027-01-02T05:00:00.000Z"),
    reg: "ABC-1234",
    model: "Model X",
    start: "2027-01-05",
    days: 2,
    dates: ["2027-01-05", "2027-01-06"],
    workers: ["Chathuranga"],
    workerIds: ["panelbeater|Chathuranga"],
    updatedAt: new Date("2027-01-02T05:00:00.000Z")
  };

  await assertSucceeds(setDoc(doc(db, "frontOfficeBookings", bookingId), booking));
  await assertSucceeds(setDoc(doc(db, "frontOfficeSystem", "bookingLock"), {
    version: 1,
    updatedAt: new Date("2027-01-02T05:00:00.000Z"),
    updatedBy: frontDeskUid
  }));

  await assertSucceeds(updateDoc(doc(db, "frontOfficeBookings", bookingId), {
    reg: "XYZ-9876",
    updatedAt: new Date("2027-01-02T06:00:00.000Z"),
    modifiedAt: new Date("2027-01-02T06:00:00.000Z"),
    modifiedBy: frontDeskUid,
    modifiedByUsername: "frontdesk1"
  }));
  await assertSucceeds(updateDoc(doc(db, "frontOfficeSystem", "bookingLock"), {
    version: 2,
    updatedAt: new Date("2027-01-02T06:00:00.000Z"),
    updatedBy: frontDeskUid
  }));
  await assertSucceeds(deleteDoc(doc(db, "frontOfficeBookings", bookingId)));
});

test("all five Front Desk accounts retain their existing booking access", async () => {
  const frontDeskUids = [
    "ICBo0Yowmkghb28ZkKUiSgFlpZl1",
    "zl8nrHOnDpWJf0FJcHW67jZK3ax1",
    "0dvgXu6g4qSncyYGlfbBWz0z7ut1",
    "OCvlNsZm1nXoXwVqmkntsjVcZDv2",
    "5AKQnZQcTAZsJ7HX0rkctDs0Er82"
  ];

  for (const [index, uid] of frontDeskUids.entries()) {
    const db = testEnv.authenticatedContext(uid).firestore();
    const bookingId = `frontdesk-account-${index + 1}-booking`;
    await assertSucceeds(setDoc(doc(db, "frontOfficeBookings", bookingId), {
      createdBy: uid,
      createdByUsername: `frontdesk${index + 1}`,
      createdAt: new Date("2027-01-02T05:00:00.000Z"),
      reg: `ABC-123${index}`,
      model: "Model X",
      start: "2027-01-05",
      days: 1,
      dates: ["2027-01-05"],
      workers: ["Chathuranga"],
      workerIds: ["panelbeater|Chathuranga"]
    }));
    await assertSucceeds(getDoc(doc(db, "frontOfficeBookings", bookingId)));
    await assertFails(getDoc(doc(db, "privateTracker", "ownerData")));
  }
});

test("verified owner retains read and write access to the private Tracker owner document", async () => {
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  const ref = doc(db, "privateTracker", "ownerData");

  await assertSucceeds(setDoc(ref, { vehicles: [], workers: {} }));
  const snapshot = await getDoc(ref);
  assert.equal(snapshot.exists(), true);
  assert.deepEqual(snapshot.data(), { vehicles: [], workers: {} });
});

test("Front Desk cannot modify or delete another account's booking", async () => {
  const otherUid = "zl8nrHOnDpWJf0FJcHW67jZK3ax1";
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "frontOfficeBookings", "other-booking"), {
      createdBy: otherUid,
      createdByUsername: "frontdesk2",
      createdAt: new Date("2027-01-02T05:00:00.000Z"),
      reg: "DEF-4567",
      model: "Model Y",
      start: "2027-01-05",
      days: 1,
      dates: ["2027-01-05"],
      workers: ["Yapa"],
      workerIds: ["painter|Yapa"]
    });
  });

  const db = testEnv.authenticatedContext(frontDeskUid).firestore();
  await assertFails(updateDoc(doc(db, "frontOfficeBookings", "other-booking"), {
    reg: "HIJ-1111",
    modifiedBy: frontDeskUid
  }));
  await assertFails(deleteDoc(doc(db, "frontOfficeBookings", "other-booking")));
});

test("Front Desk cannot change booking ownership or inject unapproved booking fields", async () => {
  const db = testEnv.authenticatedContext(frontDeskUid).firestore();
  const bookingId = "frontdesk-booking-fields";
  await setDoc(doc(db, "frontOfficeBookings", bookingId), {
    createdBy: frontDeskUid,
    createdByUsername: "frontdesk1",
    createdAt: new Date("2027-01-02T05:00:00.000Z"),
    reg: "ABC-1234",
    model: "Model X",
    start: "2027-01-05",
    days: 1,
    dates: ["2027-01-05"],
    workers: ["Chathuranga"],
    workerIds: ["panelbeater|Chathuranga"]
  });

  await assertFails(updateDoc(doc(db, "frontOfficeBookings", bookingId), {
    createdBy: "attacker",
    modifiedBy: frontDeskUid
  }));
  await assertFails(updateDoc(doc(db, "frontOfficeBookings", bookingId), {
    managementApproved: true,
    modifiedBy: frontDeskUid
  }));
  await assertFails(deleteDoc(doc(db, "frontOfficeSystem", "bookingLock")));
});

test("Front Desk cannot read or write the private Tracker owner document", async () => {
  const db = testEnv.authenticatedContext(frontDeskUid).firestore();
  await assertFails(getDoc(doc(db, "privateTracker", "ownerData")));
  await assertFails(setDoc(doc(db, "privateTracker", "ownerData"), { vehicles: [] }));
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

test("all five Front Desk accounts can create and update only pending quality reports with matching audit records", async () => {
  const frontDeskUids = [
    "ICBo0Yowmkghb28ZkKUiSgFlpZl1",
    "zl8nrHOnDpWJf0FJcHW67jZK3ax1",
    "0dvgXu6g4qSncyYGlfbBWz0z7ut1",
    "OCvlNsZm1nXoXwVqmkntsjVcZDv2",
    "5AKQnZQcTAZsJ7HX0rkctDs0Er82"
  ];

  for (const [index, uid] of frontDeskUids.entries()) {
    const db = testEnv.authenticatedContext(uid).firestore();
    const issueId = `frontdesk-account-${index + 1}-issue`;
    const createAuditId = `frontdesk-account-${index + 1}-create-audit`;
    const issue = qualityIssue(issueId, {
      createdBy: uid,
      updatedBy: uid,
      lastAuditId: createAuditId
    });
    const createBatch = writeBatch(db);
    createBatch.set(doc(db, "employeeQualityIssues", issueId), issue);
    createBatch.set(doc(db, "employeeAuditLogs", createAuditId), {
      targetCollection: "employeeQualityIssues",
      targetId: issueId,
      action: "quality-issue-created",
      actorUid: uid,
      actorName: "Front Desk",
      timestamp: "2027-01-02T05:00:00.000Z",
      before: null,
      after: issue
    });
    await assertSucceeds(createBatch.commit());

    const updateAuditId = `frontdesk-account-${index + 1}-update-audit`;
    const updatedIssue = {
      ...issue,
      description: "Updated paint finish concern",
      updatedAt: "2027-01-02T06:00:00.000Z",
      updatedBy: uid,
      lastAuditId: updateAuditId
    };
    const updateBatch = writeBatch(db);
    updateBatch.update(doc(db, "employeeQualityIssues", issueId), {
      description: updatedIssue.description,
      updatedAt: updatedIssue.updatedAt,
      updatedBy: uid,
      lastAuditId: updateAuditId
    });
    updateBatch.set(doc(db, "employeeAuditLogs", updateAuditId), {
      targetCollection: "employeeQualityIssues",
      targetId: issueId,
      action: "quality-issue-updated",
      actorUid: uid,
      actorName: "Front Desk",
      timestamp: "2027-01-02T06:00:00.000Z",
      before: issue,
      after: updatedIssue
    });
    await assertSucceeds(updateBatch.commit());
  }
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


function correctionRecord(id, overrides = {}) {
  return {
    sourceType: "quality",
    sourceRecordId: "quality-issue-1",
    qualityIssueId: "quality-issue-1",
    performanceMonth: "2026-12",
    employeeIds: ["employee-1", "employee-2"],
    reason: "Verified late customer concern",
    status: "Pending management approval",
    createdAt: "2027-01-02T05:00:00.000Z",
    createdBy: "owner-uid",
    lastAuditId: `audit-${id}`,
    ...overrides
  };
}

function correctionAudit(id, action, after) {
  return {
    targetCollection: "employeeScoreCorrections",
    targetId: id,
    action,
    actorUid: "owner-uid",
    actorName: "Management",
    timestamp: "2027-01-02T06:00:00.000Z",
    before: null,
    after
  };
}

async function seedCorrection(id, overrides = {}) {
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "employeeScoreCorrections", id),
      correctionRecord(id, overrides));
  });
}

test("management can create a valid pending score correction with audit", async () => {
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  const id = "correction-create-valid";
  const record = correctionRecord(id);
  const batch = writeBatch(db);
  batch.set(doc(db, "employeeScoreCorrections", id), record);
  batch.set(doc(db, "employeeAuditLogs", record.lastAuditId),
    correctionAudit(id, "score-correction-requested", record));
  await assertSucceeds(batch.commit());
});

test("management cannot create a correction with an invalid source type", async () => {
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  const id = "correction-create-invalid";
  const record = correctionRecord(id, { sourceType: "manual-override" });
  const batch = writeBatch(db);
  batch.set(doc(db, "employeeScoreCorrections", id), record);
  batch.set(doc(db, "employeeAuditLogs", record.lastAuditId),
    correctionAudit(id, "score-correction-requested", record));
  await assertFails(batch.commit());
});

test("management can approve one employee at a time in a correction", async () => {
  const id = "correction-step-one";
  await seedCorrection(id);
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  const auditId = "audit-correction-step-one";
  const update = {
    approvedEmployeeIds: ["employee-1"],
    revisedPerformanceIds: ["employee-1_2026-12_revision_2"],
    awardReviewRequired: true,
    reviewRemarks: "Verified and approved for employee one.",
    reviewedAt: "2027-01-02T06:00:00.000Z",
    reviewedBy: "owner-uid",
    lastAuditId: auditId
  };
  const batch = writeBatch(db);
  batch.update(doc(db, "employeeScoreCorrections", id), update);
  batch.set(doc(db, "employeeAuditLogs", auditId),
    correctionAudit(id, "score-correction-employee-approved", update));
  await assertSucceeds(batch.commit());
});

test("management cannot approve a correction for an employee outside its original employee list", async () => {
  const id = "correction-step-outsider";
  await seedCorrection(id);
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  const auditId = "audit-correction-outsider";
  const update = {
    approvedEmployeeIds: ["employee-3"],
    revisedPerformanceIds: ["employee-3_2026-12_revision_2"],
    awardReviewRequired: true,
    reviewRemarks: "Invalid employee.",
    reviewedAt: "2027-01-02T06:00:00.000Z",
    reviewedBy: "owner-uid",
    lastAuditId: auditId
  };
  const batch = writeBatch(db);
  batch.update(doc(db, "employeeScoreCorrections", id), update);
  batch.set(doc(db, "employeeAuditLogs", auditId),
    correctionAudit(id, "score-correction-employee-approved", update));
  await assertFails(batch.commit());
});

test("management cannot reject a correction after an employee revision has been applied", async () => {
  const id = "correction-reject-after-progress";
  await seedCorrection(id, { approvedEmployeeIds: ["employee-1"] });
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  const auditId = "audit-correction-reject-after-progress";
  const update = {
    status: "Rejected",
    reviewRemarks: "Attempted rejection after partial approval.",
    reviewedAt: "2027-01-02T06:00:00.000Z",
    reviewedBy: "owner-uid",
    lastAuditId: auditId
  };
  const batch = writeBatch(db);
  batch.update(doc(db, "employeeScoreCorrections", id), update);
  batch.set(doc(db, "employeeAuditLogs", auditId),
    correctionAudit(id, "score-correction-rejected", update));
  await assertFails(batch.commit());
});

test("management cannot mark a correction Approved before every employee is processed", async () => {
  const id = "correction-premature-final";
  await seedCorrection(id);
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  const auditId = "audit-correction-premature-final";
  const update = {
    approvedEmployeeIds: ["employee-1"],
    revisedPerformanceIds: ["employee-1_2026-12_revision_2"],
    awardReviewRequired: true,
    status: "Approved",
    reviewRemarks: "Premature final approval.",
    reviewedAt: "2027-01-02T06:00:00.000Z",
    reviewedBy: "owner-uid",
    lastAuditId: auditId
  };
  const batch = writeBatch(db);
  batch.update(doc(db, "employeeScoreCorrections", id), update);
  batch.set(doc(db, "employeeAuditLogs", auditId),
    correctionAudit(id, "score-correction-employee-approved", update));
  await assertFails(batch.commit());
});


function minimalEmployeeProfile(employeeId, employeeNumber, employeeNumberKey, lastAuditId) {
  return {
    employeeId,
    employeeNumber,
    employeeNumberKey,
    name: "Test Employee",
    jobCategories: ["painter"],
    createdAt: "2027-01-02T05:00:00.000Z",
    createdBy: "owner-uid",
    updatedAt: "2027-01-02T05:00:00.000Z",
    updatedBy: "owner-uid",
    lastAuditId
  };
}

function profileAudit(employeeId, auditId, after) {
  return {
    targetCollection: "employeeProfiles",
    targetId: employeeId,
    action: "profile-created",
    actorUid: "owner-uid",
    actorName: "Management",
    timestamp: "2027-01-02T05:00:00.000Z",
    before: null,
    after
  };
}

test("employee profile and unique number index can be reserved atomically", async () => {
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  const employeeId = "employee-index-create";
  const numberKey = "emp-100";
  const auditId = "audit-profile-index-create";
  const profile = minimalEmployeeProfile(employeeId, "EMP-100", numberKey, auditId);
  const batch = writeBatch(db);
  batch.set(doc(db, "employeeProfiles", employeeId), profile);
  batch.set(doc(db, "employeeNumberIndex", numberKey), {
    employeeId,
    employeeNumber: "EMP-100",
    updatedAt: "2027-01-02T05:00:00.000Z"
  });
  batch.set(doc(db, "employeeAuditLogs", auditId),
    profileAudit(employeeId, auditId, profile));
  await assertSucceeds(batch.commit());
});




function profilePhotoAudit(employeeId, auditId) {
  return {
    targetCollection: "employeeProfilePhotos",
    targetId: employeeId,
    action: "profile-photo-updated",
    actorUid: "owner-uid",
    actorName: "Management",
    timestamp: "2027-01-02T05:00:00.000Z",
    before: null,
    after: { mimeType: "image/jpeg", width: 320, height: 420, byteLength: 12000 }
  };
}

async function seedProfilePhotoOwnerState(employeeId, photoDocumentId = employeeId) {
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "employeeProfiles", employeeId), {
      employeeId,
      employeeNumber: "EMP-PHOTO-1",
      employeeNumberKey: "emp-photo-1",
      photoDocumentId,
      createdAt: "2027-01-02T05:00:00.000Z"
    });
  });
}

test("owner can save an audited profile photo linked to the employee profile", async () => {
  const employeeId = "employee-photo-linked";
  await seedProfilePhotoOwnerState(employeeId);
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  const auditId = "audit-profile-photo-linked";
  const batch = writeBatch(db);
  batch.set(doc(db, "employeeProfilePhotos", employeeId), {
    employeeId,
    imageDataUrl: "data:image/jpeg;base64,dGVzdA==",
    mimeType: "image/jpeg",
    width: 320,
    height: 420,
    byteLength: 4,
    lastAuditId: auditId
  });
  batch.set(doc(db, "employeeAuditLogs", auditId),
    profilePhotoAudit(employeeId, auditId));
  await assertSucceeds(batch.commit());
});

test("profile photo cannot be saved when the employee profile does not reference it", async () => {
  const employeeId = "employee-photo-unlinked";
  await seedProfilePhotoOwnerState(employeeId, "different-photo-id");
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  const auditId = "audit-profile-photo-unlinked";
  const batch = writeBatch(db);
  batch.set(doc(db, "employeeProfilePhotos", employeeId), {
    employeeId,
    imageDataUrl: "data:image/jpeg;base64,dGVzdA==",
    lastAuditId: auditId
  });
  batch.set(doc(db, "employeeAuditLogs", auditId),
    profilePhotoAudit(employeeId, auditId));
  await assertFails(batch.commit());
});

test("profile photo payloads above the Firestore size guard are rejected", async () => {
  const employeeId = "employee-photo-too-large";
  await seedProfilePhotoOwnerState(employeeId);
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  const auditId = "audit-profile-photo-too-large";
  const batch = writeBatch(db);
  batch.set(doc(db, "employeeProfilePhotos", employeeId), {
    employeeId,
    imageDataUrl: "x".repeat(650001),
    lastAuditId: auditId
  });
  batch.set(doc(db, "employeeAuditLogs", auditId),
    profilePhotoAudit(employeeId, auditId));
  await assertFails(batch.commit());
});

test("Front Desk cannot read or write employee profile photos", async () => {
  const db = testEnv.authenticatedContext(frontDeskUid).firestore();
  await assertFails(getDoc(doc(db, "employeeProfilePhotos", "employee-photo")));
  await assertFails(setDoc(doc(db, "employeeProfilePhotos", "employee-photo"), {
    employeeId: "employee-photo",
    imageDataUrl: "data:image/jpeg;base64,dGVzdA==",
    lastAuditId: "audit-frontdesk-photo"
  }));
});

test("an existing employee number index cannot be reassigned to another profile", async () => {
  const numberKey = "emp-occupied";
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, "employeeProfiles", "employee-original"), {
      employeeId: "employee-original",
      employeeNumber: "EMP-OCCUPIED",
      employeeNumberKey: numberKey,
      createdAt: "2027-01-01T05:00:00.000Z"
    });
    await setDoc(doc(db, "employeeProfiles", "employee-attacker"), {
      employeeId: "employee-attacker",
      employeeNumber: "EMP-OTHER",
      employeeNumberKey: "emp-other",
      createdAt: "2027-01-01T05:00:00.000Z"
    });
    await setDoc(doc(db, "employeeNumberIndex", numberKey), {
      employeeId: "employee-original",
      employeeNumber: "EMP-OCCUPIED"
    });
  });

  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  await assertFails(updateDoc(doc(db, "employeeNumberIndex", numberKey), {
    employeeId: "employee-attacker",
    employeeNumber: "EMP-OCCUPIED"
  }));
});

test("an employee number index cannot be deleted while its profile still references it", async () => {
  const numberKey = "emp-retained";
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, "employeeProfiles", "employee-retained"), {
      employeeId: "employee-retained",
      employeeNumber: "EMP-RETAINED",
      employeeNumberKey: numberKey,
      createdAt: "2027-01-01T05:00:00.000Z"
    });
    await setDoc(doc(db, "employeeNumberIndex", numberKey), {
      employeeId: "employee-retained",
      employeeNumber: "EMP-RETAINED"
    });
  });

  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  await assertFails(deleteDoc(doc(db, "employeeNumberIndex", numberKey)));
});

test("employee number changes must release the old index and reserve the new one atomically", async () => {
  const employeeId = "employee-index-change";
  const oldKey = "emp-old";
  const newKey = "emp-new";
  const oldProfile = minimalEmployeeProfile(employeeId, "EMP-OLD", oldKey, "audit-old");
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, "employeeProfiles", employeeId), oldProfile);
    await setDoc(doc(db, "employeeNumberIndex", oldKey), {
      employeeId,
      employeeNumber: "EMP-OLD"
    });
  });

  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  const auditId = "audit-profile-number-change";
  const updatedProfile = {
    ...oldProfile,
    employeeNumber: "EMP-NEW",
    employeeNumberKey: newKey,
    updatedAt: "2027-01-02T06:00:00.000Z",
    lastAuditId: auditId
  };
  const batch = writeBatch(db);
  batch.update(doc(db, "employeeProfiles", employeeId), updatedProfile);
  batch.delete(doc(db, "employeeNumberIndex", oldKey));
  batch.set(doc(db, "employeeNumberIndex", newKey), {
    employeeId,
    employeeNumber: "EMP-NEW",
    updatedAt: "2027-01-02T06:00:00.000Z"
  });
  batch.set(doc(db, "employeeAuditLogs", auditId),
    profileAudit(employeeId, auditId, updatedProfile));
  await assertSucceeds(batch.commit());
});


async function seedAwardApprovalState(monthId, employeeId, score, awardType) {
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, "employeeProfiles", employeeId), {
      employeeId,
      name: "Award Winner",
      jobCategories: ["painter"],
      employeeNumber: "EMP-AWARD-1",
      employeeNumberKey: "emp-award-1",
      createdAt: "2027-01-01T05:00:00.000Z"
    });
    await setDoc(doc(db, "employeeMonthlyPerformance", `${employeeId}_${monthId}`), {
      employeeId,
      performanceMonth: monthId,
      approvedSnapshot: false,
      status: "Ready for Review",
      finalTotalScore: score,
      awardType: null
    });
    await setDoc(doc(db, "employeeMonthlyCycles", monthId), {
      performanceMonth: monthId,
      status: "Ready for Review",
      goldWinner: null,
      silverWinner: null,
      createdAt: "2027-01-01T05:00:00.000Z"
    });
  });
}

function awardAudit(awardId, award) {
  return {
    targetCollection: "employeeAwards",
    targetId: awardId,
    action: "monthly-award-created",
    actorUid: "owner-uid",
    actorName: "Management",
    timestamp: "2027-01-02T06:00:00.000Z",
    before: null,
    after: award
  };
}

test("Gold award creation requires the matching approved cycle and performance snapshot", async () => {
  const monthId = "2026-09";
  const employeeId = "employee-award-gold";
  const score = 96;
  await seedAwardApprovalState(monthId, employeeId, score, "Gold");
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  const performanceId = `${employeeId}_${monthId}`;
  const performanceAuditId = "audit-award-performance";
  const cycleAuditId = "audit-award-cycle";
  const awardId = `${employeeId}_${monthId}_Gold`;
  const awardAuditId = "audit-award-gold";
  const performanceUpdate = {
    approvedSnapshot: true,
    status: "Approved",
    approvedAt: "2027-01-02T06:00:00.000Z",
    approvedBy: "owner-uid",
    awardType: "Gold",
    lastAuditId: performanceAuditId
  };
  const cycleUpdate = {
    status: "Approved",
    approvedAt: "2027-01-02T06:00:00.000Z",
    approvedBy: "owner-uid",
    goldWinner: employeeId,
    silverWinner: null,
    approvedRanking: [{ employeeId, score }],
    updatedAt: "2027-01-02T06:00:00.000Z",
    updatedBy: "owner-uid",
    lastAuditId: cycleAuditId
  };
  const award = {
    employeeId,
    employeeName: "Award Winner",
    jobCategories: ["painter"],
    performanceMonth: monthId,
    awardType: "Gold",
    score,
    starValue: 1,
    createdAt: "2027-01-02T06:00:00.000Z",
    createdBy: "owner-uid",
    lastAuditId: awardAuditId
  };
  const batch = writeBatch(db);
  batch.update(doc(db, "employeeMonthlyPerformance", performanceId), performanceUpdate);
  batch.set(doc(db, "employeeAuditLogs", performanceAuditId), {
    targetCollection: "employeeMonthlyPerformance",
    targetId: performanceId,
    action: "monthly-performance-approved",
    actorUid: "owner-uid",
    actorName: "Management",
    timestamp: "2027-01-02T06:00:00.000Z",
    before: null,
    after: performanceUpdate
  });
  batch.update(doc(db, "employeeMonthlyCycles", monthId), cycleUpdate);
  batch.set(doc(db, "employeeAuditLogs", cycleAuditId),
    ownerAudit(monthId, cycleAuditId, "monthly-cycle-approved", cycleUpdate));
  batch.set(doc(db, "employeeAwards", awardId), award);
  batch.set(doc(db, "employeeAuditLogs", awardAuditId), awardAudit(awardId, award));
  await assertSucceeds(batch.commit());
});

test("an award cannot be created if the cycle does not identify that employee as its winner", async () => {
  const monthId = "2026-08";
  const employeeId = "employee-not-winner";
  await seedAwardApprovalState(monthId, employeeId, 90, "Gold");
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  const awardId = `${employeeId}_${monthId}_Gold`;
  const award = {
    employeeId,
    employeeName: "Award Winner",
    jobCategories: ["painter"],
    performanceMonth: monthId,
    awardType: "Gold",
    score: 90,
    starValue: 1,
    createdAt: "2027-01-02T06:00:00.000Z",
    createdBy: "owner-uid",
    lastAuditId: "audit-award-not-winner"
  };
  const batch = writeBatch(db);
  batch.set(doc(db, "employeeAwards", awardId), award);
  batch.set(doc(db, "employeeAuditLogs", award.lastAuditId),
    awardAudit(awardId, award));
  await assertFails(batch.commit());
});

test("an award cannot be created against an unapproved performance snapshot", async () => {
  const monthId = "2026-07";
  const employeeId = "employee-unapproved-award";
  await seedAwardApprovalState(monthId, employeeId, 88, "Gold");
  await testEnv.withSecurityRulesDisabled(async context => {
    await updateDoc(doc(context.firestore(), "employeeMonthlyCycles", monthId), {
      status: "Approved",
      goldWinner: employeeId
    });
  });
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  const awardId = `${employeeId}_${monthId}_Gold`;
  const award = {
    employeeId,
    employeeName: "Award Winner",
    jobCategories: ["painter"],
    performanceMonth: monthId,
    awardType: "Gold",
    score: 88,
    starValue: 1,
    createdAt: "2027-01-02T06:00:00.000Z",
    createdBy: "owner-uid",
    lastAuditId: "audit-award-unapproved"
  };
  const batch = writeBatch(db);
  batch.set(doc(db, "employeeAwards", awardId), award);
  batch.set(doc(db, "employeeAuditLogs", award.lastAuditId),
    awardAudit(awardId, award));
  await assertFails(batch.commit());
});


test("management cannot create an audit record with an unknown action", async () => {
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  await assertFails(setDoc(doc(db, "employeeAuditLogs", "audit-unknown-action"), {
    targetCollection: "employeeProfiles",
    targetId: "employee-1",
    action: "unapproved-arbitrary-action",
    actorUid: "owner-uid",
    actorName: "Management",
    timestamp: "2027-01-02T06:00:00.000Z"
  }));
});

test("management cannot create an orphan audit without its target record", async () => {
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com",
    email_verified: true
  }).firestore();
  await assertFails(setDoc(doc(db, "employeeAuditLogs", "audit-orphan"), {
    targetCollection: "employeeProfiles",
    targetId: "missing-profile",
    action: "profile-created",
    actorUid: "owner-uid",
    actorName: "Management",
    timestamp: "2027-01-02T06:00:00.000Z"
  }));
});

test("approved-month correction revision requires matching correction progress", async () => {
  const employeeId = "revision-employee";
  const monthId = "2026-06";
  const correctionId = "revision-correction";
  const revisionId = employeeId + "_" + monthId + "_r2";
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, "employeeMonthlyPerformance", employeeId + "_" + monthId), {
      employeeId, performanceMonth: monthId, approvedSnapshot: true, revisionNumber: 1
    });
    await setDoc(doc(db, "employeeMonthlyCycles", monthId), {
      performanceMonth: monthId, status: "Approved"
    });
    await setDoc(doc(db, "employeeScoreCorrections", correctionId), {
      sourceType: "quality", sourceRecordId: "quality-issue-revision", performanceMonth: monthId, employeeIds: [employeeId],
      approvedEmployeeIds: [], revisedPerformanceIds: [],
      status: "Pending management approval", createdBy: "owner-uid"
    });
    await setDoc(doc(db, "employeeQualityIssues", "quality-issue-revision"), qualityIssue("quality-issue-revision", {
      status: "Verified", attributions: [{ employeeId, responsibility: "employee", verified: true, approved: false }]
    }));
    await setDoc(doc(db, "employeeProfiles", employeeId), {
      employeeId, employeeNumber: "EMP-REV-1", employeeNumberKey: "emp-rev-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      latestApprovedMonthlyScore: 80, latestApprovedMonth: monthId
    });
    await setDoc(doc(db, "employeeNumberIndex", "emp-rev-1"), {
      employeeId, employeeNumber: "EMP-REV-1"
    });
  });
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com", email_verified: true
  }).firestore();
  const correctionAuditId = "audit-revision-progress";
  const performanceAuditId = "audit-revision-performance";
  const sourceAuditId = "audit-revision-source";
  const profileAuditId = "audit-revision-profile";
  const correctionUpdate = {
    approvedEmployeeIds: [employeeId], revisedPerformanceIds: [revisionId],
    status: "Approved", awardReviewRequired: true, reviewRemarks: "Approved",
    reviewedAt: "2027-01-02T06:00:00.000Z", reviewedBy: "owner-uid",
    lastAuditId: correctionAuditId
  };
  const performance = {
    employeeId, performanceMonth: monthId, revisionNumber: 2,
    previousRevisionId: employeeId + "_" + monthId, correctionId,
    correctionSourceType: "quality", approvedSnapshot: true,
    status: "Approved (Corrected)", approvedBy: "owner-uid",
    awardReviewRequired: true, finalTotalScore: 85, lastAuditId: performanceAuditId
  };
  const sourceUpdate = {
    attributions: [{ employeeId, responsibility: "employee", verified: true, approved: true }],
    pendingScoreCorrection: false, correctionStatus: "Approved",
    correctionApprovedAt: "2027-01-02T06:00:00.000Z", correctionApprovedBy: "owner-uid",
    lastAuditId: sourceAuditId
  };
  const profileUpdate = {
    latestApprovedMonthlyScore: 85, latestApprovedMonth: monthId,
    updatedAt: "2027-01-02T06:00:00.000Z", updatedBy: "owner-uid", lastAuditId: profileAuditId
  };
  const batch = writeBatch(db);
  batch.update(doc(db, "employeeQualityIssues", "quality-issue-revision"), sourceUpdate);
  batch.set(doc(db, "employeeAuditLogs", sourceAuditId), {
    targetCollection: "employeeQualityIssues", targetId: "quality-issue-revision",
    action: "quality-score-correction-approved", actorUid: "owner-uid",
    actorName: "Management", timestamp: "2027-01-02T06:00:00.000Z", before: null, after: sourceUpdate
  });
  batch.update(doc(db, "employeeProfiles", employeeId), profileUpdate);
  batch.set(doc(db, "employeeAuditLogs", profileAuditId), {
    targetCollection: "employeeProfiles", targetId: employeeId,
    action: "latest-approved-score-corrected", actorUid: "owner-uid",
    actorName: "Management", timestamp: "2027-01-02T06:00:00.000Z", before: null, after: profileUpdate
  });
  batch.update(doc(db, "employeeScoreCorrections", correctionId), correctionUpdate);
  batch.set(doc(db, "employeeAuditLogs", correctionAuditId),
    correctionAudit(correctionId, "score-correction-employee-approved", correctionUpdate));
  batch.set(doc(db, "employeeMonthlyPerformance", revisionId), performance);
  batch.set(doc(db, "employeeAuditLogs", performanceAuditId), {
    targetCollection: "employeeMonthlyPerformance", targetId: revisionId,
    action: "approved-month-performance-corrected", actorUid: "owner-uid",
    actorName: "Management", timestamp: "2027-01-02T06:00:00.000Z",
    before: null, after: performance
  });
  await assertSucceeds(batch.commit());
});

test("approved-month correction revision is denied without an approved employee step", async () => {
  const employeeId = "revision-employee-denied";
  const monthId = "2026-04";
  const correctionId = "revision-correction-denied";
  const revisionId = employeeId + "_" + monthId + "_r2";
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, "employeeMonthlyPerformance", employeeId + "_" + monthId), {
      employeeId, performanceMonth: monthId, approvedSnapshot: true, revisionNumber: 1
    });
    await setDoc(doc(db, "employeeMonthlyCycles", monthId), {
      performanceMonth: monthId, status: "Approved"
    });
    await setDoc(doc(db, "employeeScoreCorrections", correctionId), {
      sourceType: "quality", sourceRecordId: "quality-issue-revision", performanceMonth: monthId, employeeIds: [employeeId],
      approvedEmployeeIds: [], revisedPerformanceIds: [],
      status: "Pending management approval", createdBy: "owner-uid"
    });
  });
  const db = testEnv.authenticatedContext("owner-uid", {
    email: "krishanthadasun79@gmail.com", email_verified: true
  }).firestore();
  const performanceAuditId = "audit-revision-no-progress";
  const performance = {
    employeeId, performanceMonth: monthId, revisionNumber: 2,
    previousRevisionId: employeeId + "_" + monthId, correctionId,
    correctionSourceType: "quality", approvedSnapshot: true,
    status: "Approved (Corrected)", approvedBy: "owner-uid",
    awardReviewRequired: true, finalTotalScore: 85, lastAuditId: performanceAuditId
  };
  const batch = writeBatch(db);
  batch.set(doc(db, "employeeMonthlyPerformance", revisionId), performance);
  batch.set(doc(db, "employeeAuditLogs", performanceAuditId), {
    targetCollection: "employeeMonthlyPerformance", targetId: revisionId,
    action: "approved-month-performance-corrected", actorUid: "owner-uid",
    actorName: "Management", timestamp: "2027-01-02T06:00:00.000Z",
    before: null, after: performance
  });
  await assertFails(batch.commit());
});
