import test from "node:test";
import assert from "node:assert/strict";
import { midnight } from "../src/worker.mjs";
for(const [zone,expected] of [["UTC","2027-01-01T00:00:00.000Z"],["Asia/Kolkata","2026-12-31T18:30:00.000Z"],["Pacific/Kiritimati","2026-12-31T10:00:00.000Z"],["America/New_York","2027-01-01T05:00:00.000Z"],["America/Sao_Paulo","2027-01-01T03:00:00.000Z"],["Australia/Sydney","2026-12-31T13:00:00.000Z"]])test(zone,()=>assert.equal(new Date(midnight(zone)).toISOString(),expected));
test("invalid zone",()=>assert.throws(()=>midnight("Not/AZone")));
