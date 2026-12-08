import {initRecovery,reserveRecovery,markRecoverySent,consumeRecovery} from "./document-recovery.mjs";
import {initExchangeReview,exchangeReviewQueue,approveExchangeReview} from "./exchange-review.mjs";
import { Wallet,keccak256,toUtf8Bytes,recoverAddress } from "ethers";
import {createHash} from "node:crypto";
import {scanOne,scanURL,parseScanPage,PAGE_LIMIT} from "./shared-reconcile.mjs";
import {ADDRESS,RECIPIENT} from "./shared-wallet.mjs";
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
test("reconciliation persists window, retries missing receipt and deduplicates a confirmed deposit",async()=>{
 const {raw,db}=adapter();await initDirectLedger(db);await initShared(db);const a=await make(db,1);
 const sender="b".repeat(40),tx="d".repeat(64),token="TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",at=now+3000;
 await createSharedChallenge(db,a.id,sender,"1".repeat(64),now+100);await verifySharedChallenge(db,a.id,sig,async()=>sender,hash,now+200);
 const index={success:true,data:[{type:"Transfer",to:ADDRESS,token_info:{address:token},transaction_id:tx,block_timestamp:at}],meta:{}};
 const receipt={id:tx,blockNumber:1,blockTimeStamp:at,receipt:{result:"SUCCESS"},log:[{address:"a614f803b6fd780986a42c78ec9c7f77e6ded13c",topics:["ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef","0".repeat(24)+sender,"0".repeat(24)+RECIPIENT],data:BigInt(a.amount).toString(16).padStart(64,"0")}]};
 const n=now+600000,opts={start:now,now:n,leaseId:"e".repeat(64),fetchPage:async()=>index,fetchReceipt:async()=>({})};
 assert.equal(await scanOne(db,opts),"retry");assert.equal(raw.prepare("SELECT watermark FROM shared_scan_v1").get().watermark,now);
 assert.equal(await scanOne(db,{...opts,now:n+1000}),"busy");
 assert.equal(await scanOne(db,{...opts,now:n+61000,fetchReceipt:async()=>receipt}),"window");
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v3").get().n,1);
 assert.equal(await scanOne(db,{...opts,now:n+122000,fetchReceipt:async()=>receipt}),"window");
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v3").get().n,1);
 assert.throws(()=>parseScanPage({success:true,data:Array(PAGE_LIMIT).fill(index.data[0])},{from:now,to:n,cursor:""}));
 const u=new URL(scanURL({from:now,to:n,cursor:"opaque"}));assert.equal(u.searchParams.get("fingerprint"),"opaque");assert.equal(u.searchParams.get("only_confirmed"),"true");raw.close();
});
test("real cryptographic invoice signature binds sender, amount and nonce; replay cannot authorize another invoice",async()=>{
 const {raw,db}=adapter();await initDirectLedger(db);await initShared(db);const a=await make(db,1),b=await make(db,2);
 // Ephemeral in-memory test wallet; no funding or broadcast.
 const wallet=Wallet.createRandom(),sender=wallet.address.slice(2).toLowerCase();
 const digest=m=>keccak256(toUtf8Bytes("\x19TRON Signed Message:\n"+toUtf8Bytes(m).length+m));
 const recover=(m,sig)=>{try{return recoverAddress(digest(m),sig).slice(2).toLowerCase()}catch{return null}};
 const hash=s=>createHash("sha256").update(s).digest("hex");
 const ca=await createSharedChallenge(db,a.id,sender,"1".repeat(64),now+100);
 const cb=await createSharedChallenge(db,b.id,sender,"2".repeat(64),now+100);
 const signed=wallet.signingKey.sign(digest(ca.message)).serialized;
 assert.notEqual(ca.message,cb.message);
 assert.equal(await verifySharedChallenge(db,b.id,signed,recover,hash,now+200),false);
 assert.equal(await verifySharedChallenge(db,a.id,signed,recover,hash,now+200),true);
 assert.equal(await verifySharedChallenge(db,a.id,signed,recover,hash,now+201),false);
 assert.equal(await recordSharedEvent(db,event(a,"a".repeat(64),sender),now+3000),"authenticated");
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v3").get().n,1);
 raw.close();
});
test("operator exchange review requires matching claim and confirmed timely event, with exactly one delivery",async()=>{
 const {raw,db}=adapter();await initDirectLedger(db);await initShared(db);await initExchangeReview(db);
 const a=await make(db,1),b=await make(db,2);const sender="b".repeat(40),tx="a".repeat(64),e=event(a,tx,sender);
 assert.equal(await recordSharedEvent(db,e,now+3000),"candidate");
 assert.equal(await approveExchangeReview(db,{invoiceId:a.id,eventId:e.event_id,evidenceDigest:"1".repeat(64),now:now+4000}),"not-eligible");
 await submitExchangeClaim(db,{invoiceId:a.id,txid:tx,provider:"Example Exchange",withdrawalRef:"verified-123",now:now+3500});
 assert.equal((await exchangeReviewQueue(db)).length,1);
 assert.equal(await approveExchangeReview(db,{invoiceId:b.id,eventId:e.event_id,evidenceDigest:"1".repeat(64),now:now+4000}),"not-eligible");
 assert.equal(await approveExchangeReview(db,{invoiceId:a.id,eventId:e.event_id,evidenceDigest:"1".repeat(64),now:now+4000}),"approved");
 assert.equal(await approveExchangeReview(db,{invoiceId:a.id,eventId:e.event_id,evidenceDigest:"1".repeat(64),now:now+4001}),"already-approved");
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v3").get().n,1);
 assert.equal(raw.prepare("SELECT state FROM shared_invoices_v3 WHERE id=?").get(a.id).state,"paid");
 assert.equal((await exchangeReviewQueue(db)).length,0);raw.close();
});
test("late or conflicting exchange claims cannot approve payment",async()=>{
 const {raw,db}=adapter();await initDirectLedger(db);await initShared(db);await initExchangeReview(db);
 const a=await make(db,1),b=await make(db,2),tx="a".repeat(64),sender="b".repeat(40),e=event(a,tx,sender);
 await recordSharedEvent(db,e,now+3000);
 for(const [i,r] of [[a,"one"],[b,"two"]])await submitExchangeClaim(db,{invoiceId:i.id,txid:tx,provider:"Example Exchange",withdrawalRef:r,now:now+3500});
 assert.equal(await approveExchangeReview(db,{invoiceId:a.id,eventId:e.event_id,evidenceDigest:"1".repeat(64),now:now+4000}),"not-eligible");
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v3").get().n,0);raw.close();
});

test("paid document recovery requires verified buyer, one-time code, and unheld delivery",async()=>{
 const {raw,db}=adapter();await initDirectLedger(db);await initShared(db);await initRecovery(db);
 const a=await make(db,1),b=await make(db,2),sender="b".repeat(40);
 await createSharedChallenge(db,a.id,sender,"1".repeat(64),now+100);await verifySharedChallenge(db,a.id,sig,async()=>sender,hash,now+200);
 await recordSharedEvent(db,event(a,"a".repeat(64),sender),now+3000);
 await db.prepare("INSERT INTO shared_document_archive_v3(invoice_id,pdf_base64,created_at) VALUES(?,?,?)").bind(a.id,"fixture",now+3500).run();
 await db.prepare("UPDATE shared_delivery_v3 SET state='unknown' WHERE invoice_id=?").bind(a.id).run();
 const args={id:"1".repeat(64),invoiceId:a.id,email:"demo@example.invalid",codeHash:"2".repeat(64),ipHash:"3".repeat(64),now:now+4000};
 assert.equal(await reserveRecovery(db,{...args,email:"wrong@example.invalid"}),null);
 assert.equal(await reserveRecovery(db,{...args,invoiceId:b.id}),null);
 assert.equal((await reserveRecovery(db,args)).email,args.email);
 assert.equal(await consumeRecovery(db,{id:args.id,codeHash:args.codeHash,now:now+5000}),null);
 await markRecoverySent(db,args.id,true);
 assert.equal(await consumeRecovery(db,{id:args.id,codeHash:"4".repeat(64),now:now+5000}),null);
 assert.equal((await consumeRecovery(db,{id:args.id,codeHash:args.codeHash,now:now+5000})).pdf_base64,"fixture");
 assert.equal(await consumeRecovery(db,{id:args.id,codeHash:args.codeHash,now:now+5001}),null);
 const another={...args,id:"5".repeat(64)};assert.ok(await reserveRecovery(db,another));await markRecoverySent(db,another.id,true);
 await db.prepare("UPDATE shared_delivery_v3 SET state='review' WHERE invoice_id=?").bind(a.id).run();
 assert.equal(await consumeRecovery(db,{id:another.id,codeHash:args.codeHash,now:now+5000}),null);
 raw.close();
});