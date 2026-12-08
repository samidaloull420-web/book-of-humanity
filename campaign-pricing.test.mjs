import test from "node:test";
import assert from "node:assert/strict";
import {humanityCampaignPrice} from "./campaign-pricing.mjs";
const start="2030-01-01T00:00:00Z",ms=Date.parse(start),day=86400000;
test("unconfigured and invalid dates fail closed",()=>{for(const d of [undefined,"","2030-02-30T00:00:00Z","2030-01-01T01:00:00Z"])assert.equal(humanityCampaignPrice(d,ms).state,"unscheduled")});
test("before start and after day 34 no price",()=>{assert.equal(humanityCampaignPrice(start,ms-1).state,"upcoming");assert.equal(humanityCampaignPrice(start,ms+34*day).state,"ended");assert.equal(humanityCampaignPrice(start,ms+34*day).priceUSDT,null)});
for(let d=1;d<=34;d++)test("UTC day boundary "+d,()=>{for(const t of [ms+(d-1)*day,ms+d*day-1]){const p=humanityCampaignPrice(start,t);assert.equal(p.day,d);assert.equal(p.amountMicrousd,(d+9)*1000000);assert.equal(p.paymentEnabled,false);assert.equal(p.nextChangeUTC,new Date(ms+d*day).toISOString())}});

test("requested dates include January 10 UTC",()=>{const start="2026-12-08T00:00:00Z";const last=humanityCampaignPrice(start,Date.parse("2027-01-10T23:59:59Z"));assert.equal(last.day,34);assert.equal(last.priceUSDT,43);assert.equal(last.endUTC,"2027-01-11T00:00:00.000Z");assert.equal(humanityCampaignPrice(start,Date.parse(last.endUTC)).state,"ended");});
