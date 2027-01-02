"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const Model=require("../worker-availability-model.js");

test("normalises legacy string and object date entries and removes duplicates",()=>{
 assert.deepEqual(Model.normaliseDateList(["2027-01-02",{date:"2027-01-03"},"2027-01-02",{date:"bad"},"bad"]),["2027-01-02","2027-01-03"]);
});

test("applies approved leave to selected workers and removes overlapping OFF dates",()=>{
 const result=Model.applyDates({"painter|Yapa":["2027-01-04"]},{"painter|Yapa":["2027-01-05"],"panelbeater|Ravindu":["2027-01-06"]},["painter|Yapa"],["2027-01-05","2027-01-05"],"LEAVE");
 assert.deepEqual(result.workerLeaveDays["painter|Yapa"],["2027-01-04","2027-01-05"]);
 assert.deepEqual(result.workerOffDays["painter|Yapa"],[]);
 assert.deepEqual(result.workerOffDays["panelbeater|Ravindu"],["2027-01-06"]);
});

test("bulk OFF dates apply to all supplied worker keys without changing unauthorized records",()=>{
 const result=Model.applyDates({},{"technician|Chamindu":[{date:"2027-01-02"}]},["technician|Chamindu","painter|Yapa"],["2027-01-03"],"OFF");
 assert.deepEqual(result.workerOffDays["technician|Chamindu"],["2027-01-02","2027-01-03"]);
 assert.deepEqual(result.workerOffDays["painter|Yapa"],["2027-01-03"]);
 assert.equal(Object.hasOwn(result,"employeeUnauthorizedLeave"),false);
});

test("removes a selected date only from the chosen availability type",()=>{
 const result=Model.removeDate({"detailer|Vinodhan":["2027-01-04","2027-01-05"]},{"detailer|Vinodhan":["2027-01-06"]},["detailer|Vinodhan"],"2027-01-04","LEAVE");
 assert.deepEqual(result.workerLeaveDays["detailer|Vinodhan"],["2027-01-05"]);
 assert.deepEqual(result.workerOffDays["detailer|Vinodhan"],["2027-01-06"]);
});

test("capacity is validated and updated by role/name key",()=>{
 assert.deepEqual(Model.setCapacity({"painter|Yapa":2},"panelbeater|Yapa",3),{"painter|Yapa":2,"panelbeater|Yapa":3});
 assert.throws(()=>Model.setCapacity({},"painter|Yapa",0),/at least 1/);
});
