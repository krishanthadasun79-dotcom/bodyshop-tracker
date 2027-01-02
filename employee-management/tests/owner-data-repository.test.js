"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {
 OwnerDataConflictError,revisionOf,buildOwnerDataUpdate,createOwnerDataRepository
}=require("../owner-data-repository.js");

test("legacy ownerData without a revision starts at revision zero",()=>{
 assert.equal(revisionOf({vehicles:[]}),0);
});
test("successful update increments revision and preserves unrelated fields",()=>{
 const current={vehicles:[{id:"v1"}],workerLeaveDays:{"painter|Yapa":["2027-01-04"]},makes:["TOYOTA"],ownerDataRevision:4};
 const next=buildOwnerDataUpdate(current,{workerOffDays:{"painter|Yapa":["2027-01-05"]}},4,"2027-01-02T10:00:00.000Z");
 assert.equal(next.ownerDataRevision,5);
 assert.deepEqual(next.vehicles,current.vehicles);
 assert.deepEqual(next.workerLeaveDays,current.workerLeaveDays);
 assert.deepEqual(next.makes,current.makes);
 assert.deepEqual(next.workerOffDays,{"painter|Yapa":["2027-01-05"]});
});
test("stale writers are rejected without overwriting the latest document",()=>{
 const current={ownerDataRevision:8,workerLeaveDays:{"painter|Yapa":["2027-01-04"]}};
 assert.throws(()=>buildOwnerDataUpdate(current,{workerOffDays:{}},7),error=>{
  assert.ok(error instanceof OwnerDataConflictError);
  assert.equal(error.code,"OWNER_DATA_CONFLICT");
  assert.equal(error.expectedRevision,7);
  assert.equal(error.actualRevision,8);
  return true;
 });
 assert.deepEqual(current.workerLeaveDays,{"painter|Yapa":["2027-01-04"]});
});
test("repository transaction merges only the supplied patch into latest data",async()=>{
 let stored={vehicles:[{id:"vehicle-1"}],workerLeaveDays:{},workerOffDays:{},ownerDataRevision:2};
 const docRef={get:async()=>({exists:true,data:()=>stored})};
 const db={runTransaction:async callback=>callback({
  get:async()=>({exists:true,data:()=>stored}),
  set:(_ref,next)=>{stored=next}
 })};
 const repository=createOwnerDataRepository({db,docRef,now:()=>"2027-01-02T10:00:00.000Z"});
 const result=await repository.update({workerCapacities:{"painter|Yapa":2}},2);
 assert.equal(result.revision,3);
 assert.deepEqual(stored.vehicles,[{id:"vehicle-1"}]);
 assert.deepEqual(stored.workerLeaveDays,{});
 assert.deepEqual(stored.workerCapacities,{"painter|Yapa":2});
});
test("repository rejects a stale transaction before writing",async()=>{
 let writes=0;
 const stored={workerLeaveDays:{},ownerDataRevision:5};
 const docRef={get:async()=>({exists:true,data:()=>stored})};
 const db={runTransaction:async callback=>callback({
  get:async()=>({exists:true,data:()=>stored}),
  set:()=>{writes++}
 })};
 const repository=createOwnerDataRepository({db,docRef});
 await assert.rejects(repository.update({workerOffDays:{}},4),error=>error.code==="OWNER_DATA_CONFLICT");
 assert.equal(writes,0);
});
test("revision metadata cannot be overwritten by a caller patch",()=>{
 assert.throws(()=>buildOwnerDataUpdate({ownerDataRevision:1},{ownerDataRevision:99},1),/managed by the repository/);
});
