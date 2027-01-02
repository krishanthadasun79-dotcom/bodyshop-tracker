(function(root){
 "use strict";
 function validDate(value){
  if(typeof value!=="string"||!/^\\d{4}-\\d{2}-\\d{2}$/.test(value))return false;
  const date=new Date(value+"T12:00:00Z");
  return !Number.isNaN(date.getTime())&&date.toISOString().slice(0,10)===value;
 }
 function normaliseDateList(values){
  return [...new Set((Array.isArray(values)?values:[]).map(item=>typeof item==="string"?item:(item&&typeof item.date==="string"?item.date:"")).filter(validDate))].sort();
 }
 function cloneMap(map){return JSON.parse(JSON.stringify(map&&typeof map==="object"&&!Array.isArray(map)?map:{}))}
 function applyDates(leaveMap,offMap,workerKeys,dates,type){
  if(type!=="LEAVE"&&type!=="OFF")throw new TypeError("Availability type must be LEAVE or OFF.");
  const selected=normaliseDateList(dates);
  if(!selected.length)throw new TypeError("At least one valid date is required.");
  const keys=[...new Set((Array.isArray(workerKeys)?workerKeys:[]).filter(key=>typeof key==="string"&&key.includes("|")))];
  if(!keys.length)throw new TypeError("At least one worker identity key is required.");
  const leave=cloneMap(leaveMap),off=cloneMap(offMap),target=type==="OFF"?off:leave,opposite=type==="OFF"?leave:off;
  keys.forEach(key=>{
   target[key]=[...new Set([...normaliseDateList(target[key]),...selected])].sort();
   opposite[key]=normaliseDateList(opposite[key]).filter(date=>!selected.includes(date));
  });
  return {workerLeaveDays:leave,workerOffDays:off};
 }
 function removeDate(leaveMap,offMap,workerKeys,date,type){
  if(!validDate(date))throw new TypeError("A valid date is required.");
  if(type!=="LEAVE"&&type!=="OFF")throw new TypeError("Availability type must be LEAVE or OFF.");
  const leave=cloneMap(leaveMap),off=cloneMap(offMap),target=type==="OFF"?off:leave;
  [...new Set((Array.isArray(workerKeys)?workerKeys:[]).filter(key=>typeof key==="string"&&key.includes("|")))]
   .forEach(key=>{target[key]=normaliseDateList(target[key]).filter(value=>value!==date)});
  return {workerLeaveDays:leave,workerOffDays:off};
 }
 function setCapacity(capacities,key,value){
  if(typeof key!=="string"||!key.includes("|"))throw new TypeError("A valid worker identity key is required.");
  if(!Number.isInteger(value)||value<1)throw new TypeError("Capacity must be a whole number of at least 1.");
  const result=cloneMap(capacities);result[key]=value;return result;
 }
 const api=Object.freeze({validDate,normaliseDateList,cloneMap,applyDates,removeDate,setCapacity});
 if(typeof module!=="undefined"&&module.exports)module.exports=api;
 if(root)root.WorkerAvailabilityModel=api;
})(typeof globalThis!=="undefined"?globalThis:this);
