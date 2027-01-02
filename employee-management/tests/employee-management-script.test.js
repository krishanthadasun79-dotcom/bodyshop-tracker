"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");

test("Employee Management inline application script parses",()=>{
 const html=fs.readFileSync(require("node:path").join(__dirname,"../../employee-management.html"),"utf8");
 const scripts=[...html.matchAll(/<script(?:\\s[^>]*)?>([\\s\\S]*?)<\\/script>/g)].map(match=>match[1]).filter(source=>source.trim());
 assert.ok(scripts.length>0,"Expected an inline application script");
 assert.doesNotThrow(()=>new vm.Script(scripts[scripts.length-1]),"Inline application script must be valid JavaScript");
});
