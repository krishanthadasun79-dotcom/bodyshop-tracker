(function(root,factory){
 const api=factory();
 if(typeof module==="object"&&module.exports)module.exports=api;
 if(root)root.OwnerDataRepository=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
 "use strict";
 const RESERVED=new Set(["ownerDataRevision","updatedAt"]);
 class OwnerDataConflictError extends Error{
  constructor(expected,actual){
   super("Tracker data changed in another session. Refresh the latest data before saving again.");
   this.name="OwnerDataConflictError";this.code="OWNER_DATA_CONFLICT";
   this.expectedRevision=expected;this.actualRevision=actual;
  }
 }
 function revisionOf(data){
  const value=Number(data&&data.ownerDataRevision);
  return Number.isSafeInteger(value)&&value>=0?value:0;
 }
 function buildOwnerDataUpdate(current,patch,expectedRevision,updatedAt){
  if(!current||typeof current!=="object"||Array.isArray(current))throw new TypeError("Current ownerData must be an object.");
  if(!patch||typeof patch!=="object"||Array.isArray(patch))throw new TypeError("OwnerData patch must be an object.");
  const actual=revisionOf(current);
  if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw new TypeError("Expected revision must be a non-negative integer.");
  if(actual!==expectedRevision)throw new OwnerDataConflictError(expectedRevision,actual);
  for(const key of Object.keys(patch))if(RESERVED.has(key))throw new TypeError("Revision and timestamp fields are managed by the repository.");
  return {...current,...patch,ownerDataRevision:actual+1,updatedAt:updatedAt||new Date().toISOString()};
 }
 function createOwnerDataRepository({db,docRef,now=()=>new Date().toISOString()}){
  if(!db||typeof db.runTransaction!=="function")throw new TypeError("A Firestore-compatible database is required.");
  if(!docRef||typeof docRef.get!=="function")throw new TypeError("A Firestore document reference is required.");
  return Object.freeze({
   async read(){
    const snapshot=await docRef.get();
    if(!snapshot.exists)throw new Error("Tracker ownerData document does not exist.");
    const data=snapshot.data();
    return {data,revision:revisionOf(data)};
   },
   async update(patch,expectedRevision){
    return db.runTransaction(async transaction=>{
     const snapshot=await transaction.get(docRef);
     if(!snapshot.exists)throw new Error("Tracker ownerData document does not exist.");
     const next=buildOwnerDataUpdate(snapshot.data(),patch,expectedRevision,now());
     transaction.set(docRef,next);
     return {data:next,revision:next.ownerDataRevision};
    });
   }
  });
 }
 return {OwnerDataConflictError,revisionOf,buildOwnerDataUpdate,createOwnerDataRepository};
});
