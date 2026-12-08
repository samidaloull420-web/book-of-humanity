import test from "node:test";
import assert from "node:assert/strict";
import {quoteDirectOrder} from "./direct-commerce.mjs";
const start="2030-01-01T00:00:00Z",s=Date.parse(start),day=86400000;
for(let d=1;d<=30;d++)test("quote locks price for campaign day "+d,()=>{
 const time=s+(d-1)*day+123,q=quoteDirectOrder(start,time);
 assert.equal(q.amount_microusd,(d+9)*1000000);
 assert.equal(q.campaign_day,d);
 assert.equal(q.issued_at,time);
 assert.equal(q.expires_at,time+3600000);
});
test("quote may cross midnight without changing price",()=>{const q=quoteDirectOrder(start,s+day-1000);assert.equal(q.amount_microusd,10000000);assert.equal(q.expires_at,s+day-1000+3600000)});
test("quote never extends past campaign end",()=>{const q=quoteDirectOrder(start,s+30*day-1000);assert.equal(q.amount_microusd,39000000);assert.equal(q.expires_at,s+30*day)});
test("no quote when unscheduled or outside campaign",()=>{for(const [a,b] of [[undefined,s],[start,s-1],[start,s+30*day],["2030-02-30T00:00:00Z",s]])assert.equal(quoteDirectOrder(a,b),null)});
test("invalid quote TTL and timestamps rejected",()=>{for(const ttl of [0,-1,59999,3600001,1.5,NaN])assert.equal(quoteDirectOrder(start,s,ttl),null);assert.equal(quoteDirectOrder(start,NaN),null)});
