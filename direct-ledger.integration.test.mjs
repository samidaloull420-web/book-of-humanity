// Local SQLite integration tests emulate the D1 prepared statement and batch API.
import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {initDirectLedger,reserveDirectInvoice,bindDirectAddress,settleDirectReceipt} from "./direct-commerce.mjs";
function adapter(){
 const raw=new DatabaseSync(":memory:");
 raw.exec("PRAGMA foreign_keys=ON");
 const db={prepare(sql){let args=[];return {bind(...a){args=a;return this},run(){const r=raw.prepare(sql).run(...args);return {meta:{changes:Number(r.changes)}}},first(){return raw.prepare(sql).get(...args)||null}}},async batch(stmts){raw.exec("BEGIN");try{const r=stmts.map(s=>s.run());raw.exec("COMMIT");return r}catch(e){raw.exec("ROLLBACK");throw e}}};
 return {raw,db};
}
const startUTC="2030-01-01T00:00:00Z",now=Date.parse(startUTC)+4*86400000+1000,walletId="f".repeat(64),termsVersion="test-1";
const uuid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const dest=n=>String(n).repeat(40);
const address=n=>"T"+String(n).repeat(33); // syntax-only synthetic addresses, never use on-chain
async function make(db,n){
 const draftId=uuid(n);
 await db.prepare("INSERT INTO direct_verified_drafts_v16(id,session_hash,email,name,country,message,lang,terms_version,consent_at,verified_at) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(draftId,"session-"+n,"demo@example.invalid","Sample","Test","Fixture","en",termsVersion,now-100,now).run();
 const a=await reserveDirectInvoice(db,{draftId,termsVersion,startUTC,walletId,now});
 assert.equal(a.amount_microusd,14000000);
 const b=await reserveDirectInvoice(db,{draftId,termsVersion,startUTC,walletId,now:now+2000});
 assert.equal(a.slot,b.slot);assert.equal(a.issued_at,b.issued_at);
 return await bindDirectAddress(db,a.slot,walletId,{index:a.slot,hex:dest(n),address:address(n)},now);
}
function receipt(txid,to,amount,at=now+1000){return {id:txid,blockNumber:1,blockTimeStamp:at,receipt:{result:"SUCCESS"},log:[{address:"a614f803b6fd780986a42c78ec9c7f77e6ded13c",topics:["ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef","0".repeat(24)+"e".repeat(40),"0".repeat(24)+to],data:BigInt(amount).toString(16).padStart(64,"0")}]}}
test("atomic ledger: verified draft, unique quote, immutable address, split payment and replay",async()=>{
 const {raw,db}=adapter();await initDirectLedger(db);
 assert.equal(await reserveDirectInvoice(db,{draftId:uuid(9),termsVersion,startUTC,walletId,now}),null);
 const a=await make(db,1),b=await make(db,2);assert.notEqual(a.slot,b.slot);
 assert.throws(()=>raw.prepare("UPDATE direct_invoices_v16 SET amount_microusd=1000000 WHERE slot=?").run(a.slot));
 assert.throws(()=>raw.prepare("UPDATE direct_invoices_v16 SET destination_hex=? WHERE slot=?").run(dest(3),a.slot));
 let tx="a".repeat(64),r=receipt(tx,a.destination_hex,2000000);
 assert.equal((await settleDirectReceipt(db,a.slot,r,tx,now)).status,"partial");
 assert.equal((await settleDirectReceipt(db,a.slot,r,tx,now)).received_microusd,2000000);
 assert.equal((await settleDirectReceipt(db,b.slot,r,tx,now)).status,"no-transfer");
 tx="b".repeat(64);r=receipt(tx,a.destination_hex,12000000);
 assert.equal((await settleDirectReceipt(db,a.slot,r,tx,now)).status,"paid");
 await settleDirectReceipt(db,a.slot,r,tx,now);
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM direct_delivery_v16").get().n,1);
 tx="c".repeat(64);r=receipt(tx,a.destination_hex,1000000);
 assert.equal((await settleDirectReceipt(db,a.slot,r,tx,now)).status,"review");
 assert.equal(raw.prepare("SELECT state FROM direct_delivery_v16 WHERE slot=?").get(a.slot).state,"hold");
 raw.close();
});
test("late payment never grants fulfillment",async()=>{
 const {raw,db}=adapter();await initDirectLedger(db);const a=await make(db,3),tx="d".repeat(64);
 assert.equal((await settleDirectReceipt(db,a.slot,receipt(tx,a.destination_hex,14000000,a.expires_at+1),tx,now)).status,"review");
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM direct_delivery_v16").get().n,0);raw.close();
});

test("old commercial records block new pricing schema without deletion",async()=>{const {raw,db}=adapter();raw.exec("CREATE TABLE shared_invoices_v3(id TEXT PRIMARY KEY); INSERT INTO shared_invoices_v3 VALUES ('legacy-order');");await assert.rejects(()=>initDirectLedger(db),/legacy-commercial-records-require-migration/);assert.equal(raw.prepare("SELECT id FROM shared_invoices_v3").get().id,"legacy-order");raw.close();});
