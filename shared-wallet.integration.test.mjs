import {initEditorial,decideEditorial,editorialPage} from "./editorial.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {initDirectLedger} from "./direct-commerce.mjs";
import {initShared,reserveShared,createSharedChallenge,verifySharedChallenge,recordSharedEvent,submitExchangeClaim} from "./shared-wallet.mjs";
const startUTC="2030-01-01T00:00:00Z",now=Date.parse(startUTC)+1000,termsVersion="fixture";
const uuid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
function adapter(){const raw=new DatabaseSync(":memory:");raw.exec("PRAGMA foreign_keys=ON");const db={prepare(sql){let args=[];return {bind(...a){args=a;return this},run(){return {meta:{changes:Number(raw.prepare(sql).run(...args).changes)}}},first(){return raw.prepare(sql).get(...args)||null},all(){return {results:raw.prepare(sql).all(...args)}}}},async batch(stmts){raw.exec("BEGIN");try{const r=stmts.map(s=>s.run());raw.exec("COMMIT");return r}catch(e){raw.exec("ROLLBACK");throw e}}};return {raw,db};}
async function make(db,n){const id=uuid(n);await db.prepare("INSERT INTO direct_verified_drafts_v2(id,session_hash,email,name,country,message,lang,terms_version,consent_at,verified_at) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(id,"session-"+n,"demo@example.invalid","Sample","Test","Fixture","en",termsVersion,now-100,now).run();return await reserveShared(db,{draftId:id,termsVersion,startUTC,precision:6,now});}
const event=(i,tx,sender,at=now+2000)=>({event_id:tx+":0",txid:tx,log_index:0,amount:i.amount,sender_hex:sender,block_time:at});
const sig="0x"+"a".repeat(130),hash=async()=>"a".repeat(64);
test("shared ledger: challenge, replay prevention, wrong sender and exchange claims",async()=>{
 const {raw,db}=adapter();await initDirectLedger(db);await initShared(db);
 const a=await make(db,1),b=await make(db,2),c=await make(db,3);
 assert.equal(a.amount,999999);assert.equal(b.amount,999998);
 assert.equal((await reserveShared(db,{draftId:a.id,termsVersion,startUTC,precision:2,now})).amount,a.amount);
 const sender="b".repeat(40);
 const ch=await createSharedChallenge(db,a.id,sender,"1".repeat(64),now+100);
 assert.match(ch.message,/Exact net USDT: 0.999999/);
 assert.match(ch.message,new RegExp(a.id));
 assert.equal(await verifySharedChallenge(db,a.id,sig,async()=>"c".repeat(40),hash,now+200),false);
 // Test doubles isolate database authorization; actual wallet signing requires separate integration.
 assert.equal(await verifySharedChallenge(db,a.id,sig,async()=>sender,hash,now+200),true);
 assert.equal(await verifySharedChallenge(db,a.id,sig,async()=>sender,hash,now+201),false);
 assert.equal(await createSharedChallenge(db,b.id,sender,"2".repeat(64),now+300),null);
 const aEvent=event(a,"a".repeat(64),sender);
 assert.equal(await recordSharedEvent(db,aEvent,now+3000),"authenticated");
 assert.equal(await recordSharedEvent(db,aEvent,now+3001),"authenticated");
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v3").get().n,1);
 assert.equal(await recordSharedEvent(db,event(b,"b".repeat(64),sender),now+3000),"candidate");
 assert.equal(raw.prepare("SELECT state FROM shared_invoices_v3 WHERE id=?").get(b.id).state,"review");
 const claim={invoiceId:b.id,txid:"b".repeat(64),provider:"Example Exchange",withdrawalRef:"ref-123",now:now+4000};
 assert.deepEqual(await submitExchangeClaim(db,claim),{status:"review",new_claim:true});
 assert.deepEqual(await submitExchangeClaim(db,claim),{status:"review",new_claim:false});
 assert.equal((await submitExchangeClaim(db,{...claim,invoiceId:c.id})).status,"not-accepted");
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v3").get().n,1);
 assert.equal(await recordSharedEvent(db,event(c,"c".repeat(64),sender,c.expires_at),c.expires_at+1),"review");
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v3").get().n,1);raw.close();
});
test("pre-proof transfers cannot settle, wrong sender cannot settle",async()=>{
 const {raw,db}=adapter();await initDirectLedger(db);await initShared(db);const a=await make(db,1),sender="b".repeat(40);
 await createSharedChallenge(db,a.id,sender,"1".repeat(64),now+100);await verifySharedChallenge(db,a.id,sig,async()=>sender,hash,now+200);
 assert.equal(await recordSharedEvent(db,event(a,"d".repeat(64),sender,now+150),now+3000),"candidate");
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v3").get().n,0);raw.close();
});

test("editorial export includes only approved paid content and no private payment information",async()=>{
 const {raw,db}=adapter();await initDirectLedger(db);await initShared(db);await initEditorial(db);
 const a=await make(db,1),b=await make(db,2),c=await make(db,3);
 const sender="b".repeat(40);await createSharedChallenge(db,a.id,sender,"1".repeat(64),now+100);await verifySharedChallenge(db,a.id,sig,async()=>sender,hash,now+200);
 await recordSharedEvent(db,event(a,"a".repeat(64),sender),now+3000);
 assert.equal(await decideEditorial(db,{invoiceId:b.id,state:"approved",reasonCode:"reviewed",now:now+4000}),false);
 assert.equal(await decideEditorial(db,{invoiceId:a.id,state:"approved",reasonCode:"reviewed",now:now+4000}),true);
 const page=await editorialPage(db,{limit:1});assert.equal(page.entries.length,1);assert.deepEqual(Object.keys(page.entries[0]).sort(),["country","lang","message","name"]);assert.equal(page.next,a.id);
 assert.equal((await editorialPage(db,{after:page.next})).entries.length,0);
 assert.equal(await decideEditorial(db,{invoiceId:a.id,state:"rejected",reasonCode:"copyright",now:now+4001}),true);
 assert.equal((await editorialPage(db)).entries.length,0);
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM editorial_audit_v1").get().n,2);raw.close();
});