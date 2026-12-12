import {initOwnerKucoin,createOwnerKucoin,matchOwnerKucoin,confirmOwnerKucoin} from "./owner-kucoin.mjs";
import {initOwnerTransfer,createOwnerTransfer,matchOwnerTransfer,confirmOwnerTransfer} from "./owner-transfer.mjs";
import {initEditionAccess,grantEditionAccess,buyerEditionPage} from "./edition-access.mjs";
import {initEdition,createEditionCandidate,editionPage,sealEdition,revokeEdition} from "./shared-edition.mjs";
import {initReceiptIntake,submitReceipt,receiptQueue,claimReceiptAlert,finishReceiptAlert,receiptType} from "./receipt-intake.mjs";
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
import {initShared,reserveShared,createSharedChallenge,verifySharedChallenge,recordSharedEvent,submitExchangeClaim,extractSharedEvents} from "./shared-wallet.mjs";
const startUTC="2030-01-01T00:00:00Z",now=Date.parse(startUTC)+1000,termsVersion="fixture";
const uuid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
function adapter(){const raw=new DatabaseSync(":memory:");raw.exec("PRAGMA foreign_keys=ON");const db={prepare(sql){let args=[];return {bind(...a){args=a;return this},run(){return {meta:{changes:Number(raw.prepare(sql).run(...args).changes)}}},first(){return raw.prepare(sql).get(...args)||null},all(){return {results:raw.prepare(sql).all(...args)}}}},async batch(stmts){raw.exec("BEGIN");try{const r=stmts.map(s=>s.run());raw.exec("COMMIT");return r}catch(e){raw.exec("ROLLBACK");throw e}}};return {raw,db};}
async function make(db,n){const id=uuid(n);await db.prepare("INSERT INTO direct_verified_drafts_v16(id,session_hash,email,name,country,message,lang,terms_version,consent_at,verified_at) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(id,"session-"+n,"demo@example.invalid","Sample","Test","Fixture","en",termsVersion,now-100,now).run();return await reserveShared(db,{draftId:id,termsVersion,startUTC,precision:6,now});}
const event=(i,tx,sender,at=now+2000)=>({event_id:tx+":0",txid:tx,log_index:0,amount:i.amount,sender_hex:sender,block_time:at});
const sig="0x"+"a".repeat(130),hash=async()=>"a".repeat(64);
test("shared ledger: challenge, replay prevention, wrong sender and exchange claims",async()=>{
 const {raw,db}=adapter();await initDirectLedger(db);await initShared(db);
 const a=await make(db,1),b=await make(db,2),c=await make(db,3);
 assert.equal(a.amount,9999999);assert.equal(b.amount,9999998);
 assert.equal((await reserveShared(db,{draftId:a.id,termsVersion,startUTC,precision:2,now})).amount,a.amount);
 const sender="b".repeat(40);
 const ch=await createSharedChallenge(db,a.id,sender,"1".repeat(64),now+100);
 assert.match(ch.message,/Exact net USDT: 9.999999/);
 assert.match(ch.message,new RegExp(a.id));
 assert.equal(await verifySharedChallenge(db,a.id,sig,async()=>"c".repeat(40),hash,now+200),false);
 // Test doubles isolate database authorization; actual wallet signing requires separate integration.
 assert.equal(await verifySharedChallenge(db,a.id,sig,async()=>sender,hash,now+200),true);
 assert.equal(await verifySharedChallenge(db,a.id,sig,async()=>sender,hash,now+201),false);
 assert.equal(await createSharedChallenge(db,b.id,sender,"2".repeat(64),now+300),null);
 const aEvent=event(a,"a".repeat(64),sender);
 assert.equal(await recordSharedEvent(db,aEvent,now+3000),"authenticated");
 assert.equal(await recordSharedEvent(db,aEvent,now+3001),"authenticated");
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v16").get().n,1);
 assert.equal(await recordSharedEvent(db,event(b,"b".repeat(64),sender),now+3000),"candidate");
 assert.equal(raw.prepare("SELECT state FROM shared_invoices_v16 WHERE id=?").get(b.id).state,"review");
 const claim={invoiceId:b.id,txid:"b".repeat(64),provider:"Example Exchange",withdrawalRef:"ref-123",now:now+4000};
 assert.deepEqual(await submitExchangeClaim(db,claim),{status:"review",new_claim:true});
 assert.deepEqual(await submitExchangeClaim(db,claim),{status:"review",new_claim:false});
 assert.equal((await submitExchangeClaim(db,{...claim,invoiceId:c.id})).status,"not-accepted");
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v16").get().n,1);
 assert.equal(await recordSharedEvent(db,event(c,"c".repeat(64),sender,c.expires_at),c.expires_at+1),"review");
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v16").get().n,1);raw.close();
});
test("pre-proof transfers cannot settle, wrong sender cannot settle",async()=>{
 const {raw,db}=adapter();await initDirectLedger(db);await initShared(db);const a=await make(db,1),sender="b".repeat(40);
 await createSharedChallenge(db,a.id,sender,"1".repeat(64),now+100);await verifySharedChallenge(db,a.id,sig,async()=>sender,hash,now+200);
 assert.equal(await recordSharedEvent(db,event(a,"d".repeat(64),sender,now+150),now+3000),"candidate");
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v16").get().n,0);raw.close();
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
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM editorial_audit_v16").get().n,2);raw.close();
});
test("reconciliation persists window, retries missing receipt and deduplicates a confirmed deposit",async()=>{
 const {raw,db}=adapter();await initDirectLedger(db);await initShared(db);const a=await make(db,1);
 const sender="b".repeat(40),tx="d".repeat(64),token="TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",at=now+3000;
 await createSharedChallenge(db,a.id,sender,"1".repeat(64),now+100);await verifySharedChallenge(db,a.id,sig,async()=>sender,hash,now+200);
 const index={success:true,data:[{type:"Transfer",to:ADDRESS,token_info:{address:token},transaction_id:tx,block_timestamp:at}],meta:{}};
 const receipt={id:tx,blockNumber:1,blockTimeStamp:at,receipt:{result:"SUCCESS"},log:[{address:"a614f803b6fd780986a42c78ec9c7f77e6ded13c",topics:["ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef","0".repeat(24)+sender,"0".repeat(24)+RECIPIENT],data:BigInt(a.amount).toString(16).padStart(64,"0")}]};
 const n=now+600000,opts={start:now,now:n,leaseId:"e".repeat(64),fetchPage:async()=>index,fetchReceipt:async()=>({})};
 assert.equal(await scanOne(db,opts),"retry");assert.equal(raw.prepare("SELECT watermark FROM shared_scan_v16").get().watermark,now);
 assert.equal(await scanOne(db,{...opts,now:n+1000}),"busy");
 assert.equal(await scanOne(db,{...opts,now:n+61000,fetchReceipt:async()=>receipt}),"window");
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v16").get().n,1);
 assert.equal(await scanOne(db,{...opts,now:n+122000,fetchReceipt:async()=>receipt}),"window");
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v16").get().n,1);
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
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v16").get().n,1);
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
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v16").get().n,1);
 assert.equal(raw.prepare("SELECT state FROM shared_invoices_v16 WHERE id=?").get(a.id).state,"paid");
 assert.equal((await exchangeReviewQueue(db)).length,0);raw.close();
});
test("late or conflicting exchange claims cannot approve payment",async()=>{
 const {raw,db}=adapter();await initDirectLedger(db);await initShared(db);await initExchangeReview(db);
 const a=await make(db,1),b=await make(db,2),tx="a".repeat(64),sender="b".repeat(40),e=event(a,tx,sender);
 await recordSharedEvent(db,e,now+3000);
 for(const [i,r] of [[a,"one"],[b,"two"]])await submitExchangeClaim(db,{invoiceId:i.id,txid:tx,provider:"Example Exchange",withdrawalRef:r,now:now+3500});
 assert.equal(await approveExchangeReview(db,{invoiceId:a.id,eventId:e.event_id,evidenceDigest:"1".repeat(64),now:now+4000}),"not-eligible");
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v16").get().n,0);raw.close();
});

test("paid document recovery requires verified buyer, one-time code, and unheld delivery",async()=>{
 const {raw,db}=adapter();await initDirectLedger(db);await initShared(db);await initRecovery(db);
 const a=await make(db,1),b=await make(db,2),sender="b".repeat(40);
 await createSharedChallenge(db,a.id,sender,"1".repeat(64),now+100);await verifySharedChallenge(db,a.id,sig,async()=>sender,hash,now+200);
 await recordSharedEvent(db,event(a,"a".repeat(64),sender),now+3000);
 await db.prepare("INSERT INTO shared_document_archive_v16(invoice_id,pdf_base64,created_at) VALUES(?,?,?)").bind(a.id,"fixture",now+3500).run();
 await db.prepare("UPDATE shared_delivery_v16 SET state='unknown' WHERE invoice_id=?").bind(a.id).run();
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
 await db.prepare("UPDATE shared_delivery_v16 SET state='review' WHERE invoice_id=?").bind(a.id).run();
 assert.equal(await consumeRecovery(db,{id:another.id,codeHash:args.codeHash,now:now+5000}),null);
 raw.close();
});
test("receipt intake is idempotent and never grants payment; duplicate transaction claims remain visible",async()=>{
 const {raw,db}=adapter();await initDirectLedger(db);await initShared(db);await initReceiptIntake(db);
 const a=await make(db,1),b=await make(db,2);
 const args={invoiceId:a.id,txid:"a".repeat(64),digest:"b".repeat(64),mime:"image/png",base64:"a".repeat(32),now:now+3000};
 const first=await submitReceipt(db,args);assert.equal(first.serial,1);assert.equal(first.created,true);
 assert.equal((await submitReceipt(db,args)).created,false);
 assert.equal((await submitReceipt(db,{...args,invoiceId:b.id})).status,"review-required");
 const second=await submitReceipt(db,{...args,invoiceId:b.id,digest:"c".repeat(64)});assert.ok(second.serial>first.serial);
 assert.equal((await receiptQueue(db))[0].claims,2);
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v16").get().n,0);
 assert.equal(raw.prepare("SELECT state FROM shared_invoices_v16 WHERE id=?").get(a.id).state,"waiting");
 const alert=await claimReceiptAlert(db,now+4000);assert.equal(alert.serial,first.serial);
 assert.equal((await claimReceiptAlert(db,now+4001)).serial,second.serial);
 await finishReceiptAlert(db,first.serial,"accepted",now+4002);
 assert.equal(await claimReceiptAlert(db,now+4003),null);
 assert.equal(await claimReceiptAlert(db,now+700000),null);
 assert.equal(raw.prepare("SELECT alert_state FROM receipt_intake_v16 WHERE serial=?").get(second.serial).alert_state,"unknown");
 assert.equal(receiptType(new Uint8Array(16)),null);
 assert.equal(receiptType(Uint8Array.from([255,216,255,...Array(11).fill(1),255,217])),"image/jpeg");raw.close();
});
test("end-to-end simulated exchange order: receipt serial, owner alert, confirmed chain event, explicit review and recovery",async()=>{
 const {raw,db}=adapter();await initDirectLedger(db);await initShared(db);await initReceiptIntake(db);await initExchangeReview(db);await initRecovery(db);
 const a=await make(db,11),tx="e".repeat(64),payer="b".repeat(40),at=now+2000;
 const photo={invoiceId:a.id,txid:tx,digest:"f".repeat(64),mime:"image/jpeg",base64:"a".repeat(32),now:now+3000};
 const submitted=await submitReceipt(db,photo);assert.ok(submitted.serial);assert.equal((await submitReceipt(db,photo)).serial,submitted.serial);
 await submitExchangeClaim(db,{invoiceId:a.id,txid:tx,provider:"Fixture Exchange",withdrawalRef:"fixture-withdrawal-001",now:now+3001});
 const alert=await claimReceiptAlert(db,now+3002);assert.equal(alert.serial,submitted.serial);await finishReceiptAlert(db,alert.serial,"accepted",now+3003);
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v16").get().n,0);
 const simulatedSolidReceipt={id:tx,blockNumber:1,blockTimeStamp:at,receipt:{result:"SUCCESS"},log:[{address:"a614f803b6fd780986a42c78ec9c7f77e6ded13c",topics:["ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef","0".repeat(24)+payer,"0".repeat(24)+RECIPIENT],data:BigInt(a.amount).toString(16).padStart(64,"0")}]};
 const events=extractSharedEvents(simulatedSolidReceipt,tx);assert.equal(events.length,1);
 assert.equal(await recordSharedEvent(db,events[0],now+4000),"candidate");
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v16").get().n,0);
 assert.equal((await exchangeReviewQueue(db))[0].event_id,events[0].event_id);
 // Simulated operator decision; never evidence of a real withdrawal.
 const approval={invoiceId:a.id,eventId:events[0].event_id,evidenceDigest:"d".repeat(64),now:now+5000};
 assert.equal(await approveExchangeReview(db,approval),"approved");assert.equal(await approveExchangeReview(db,approval),"already-approved");
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v16").get().n,1);
 assert.equal(raw.prepare("SELECT state FROM shared_delivery_v16 WHERE invoice_id=?").get(a.id).state,"pending");
 // Simulate successful rendering and mail provider response; do not contact external services.
 await db.prepare("INSERT INTO shared_document_archive_v16(invoice_id,pdf_base64,created_at) VALUES(?,?,?)").bind(a.id,"fixture-pdf",now+6000).run();
 await db.prepare("UPDATE shared_delivery_v16 SET state='accepted' WHERE invoice_id=?").bind(a.id).run();
 const recovery={id:"1".repeat(64),invoiceId:a.id,email:"demo@example.invalid",codeHash:"2".repeat(64),ipHash:"3".repeat(64),now:now+7000};
 assert.ok(await reserveRecovery(db,recovery));await markRecoverySent(db,recovery.id,true);
 assert.equal((await consumeRecovery(db,{id:recovery.id,codeHash:recovery.codeHash,now:now+8000})).pdf_base64,"fixture-pdf");
 assert.equal(await consumeRecovery(db,{id:recovery.id,codeHash:recovery.codeHash,now:now+8001}),null);
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM shared_delivery_v16").get().n,1);raw.close();
});
test("private edition candidate includes only reviewed paid entries, cannot seal stale decisions and supports revocation",async()=>{
 const {raw,db}=adapter();await initDirectLedger(db);await initShared(db);await initEditorial(db);await initEdition(db);
 const a=await make(db,1),b=await make(db,2),sender="b".repeat(40),id=uuid(99),id2=uuid(98);
 await createSharedChallenge(db,a.id,sender,"1".repeat(64),now+100);await verifySharedChallenge(db,a.id,sig,async()=>sender,hash,now+200);await recordSharedEvent(db,event(a,"a".repeat(64),sender),now+3000);
 await assert.rejects(()=>createEditionCandidate(db,{id,campaignEnd:now+10000,now:now+4000}));
 assert.equal(await createEditionCandidate(db,{id,campaignEnd:now,now:now+4000}),false);
 await decideEditorial(db,{invoiceId:a.id,state:"approved",reasonCode:"reviewed",now:now+4000});
 assert.equal(await createEditionCandidate(db,{id,campaignEnd:now,now:now+4001}),true);
 assert.equal(await createEditionCandidate(db,{id,campaignEnd:now,now:now+4002}),false);
 const page=await editionPage(db,{id});assert.equal(page.entries.length,1);assert.deepEqual(Object.keys(page.entries[0]).sort(),["country","lang","message","name","position"]);
 await decideEditorial(db,{invoiceId:a.id,state:"rejected",reasonCode:"rights",now:now+4003});assert.equal(await sealEdition(db,id),null);
 assert.equal(await revokeEdition(db,id),true);assert.equal((await editionPage(db,{id})).entries.length,0);
 await decideEditorial(db,{invoiceId:a.id,state:"approved",reasonCode:"reviewed",now:now+4004});
 assert.equal(await createEditionCandidate(db,{id:id2,campaignEnd:now,now:now+4005}),true);
 assert.match(await sealEdition(db,id2),/^[0-9a-f]{64}$/);
 assert.equal(await sealEdition(db,id2),null);assert.equal(await revokeEdition(db,id2),true);
 assert.equal((await editionPage(db,{id:id2})).entries.length,0);raw.close();
});
test("buyer edition access requires one-time verified recovery and sealed edition; expires and respects revocation",async()=>{
 const {raw,db}=adapter();await initDirectLedger(db);await initShared(db);await initEditorial(db);await initEdition(db);await initRecovery(db);await initEditionAccess(db);
 const a=await make(db,1),sender="b".repeat(40),id=uuid(99),token="a".repeat(64);
 await createSharedChallenge(db,a.id,sender,"1".repeat(64),now+100);await verifySharedChallenge(db,a.id,sig,async()=>sender,hash,now+200);await recordSharedEvent(db,event(a,"a".repeat(64),sender),now+3000);
 await db.prepare("INSERT INTO shared_document_archive_v16(invoice_id,pdf_base64,created_at) VALUES(?,?,?)").bind(a.id,"fixture-pdf",now+3001).run();
 await db.prepare("UPDATE shared_delivery_v16 SET state='accepted' WHERE invoice_id=?").bind(a.id).run();
 const recovery={id:"1".repeat(64),invoiceId:a.id,email:"demo@example.invalid",codeHash:"2".repeat(64),ipHash:"3".repeat(64),now:now+4000};
 assert.ok(await reserveRecovery(db,recovery));await markRecoverySent(db,recovery.id,true);
 const grant={id:token,recoveryId:recovery.id,codeHash:recovery.codeHash,now:now+5000};
 assert.equal(await grantEditionAccess(db,grant),false);
 assert.ok(await consumeRecovery(db,{id:recovery.id,codeHash:recovery.codeHash,now:now+5000}));
 assert.equal(await grantEditionAccess(db,{...grant,codeHash:"f".repeat(64)}),false);
 assert.equal(await grantEditionAccess(db,grant),true);assert.equal(await grantEditionAccess(db,{...grant,id:"e".repeat(64)}),false);
 assert.equal(await buyerEditionPage(db,{id:"f".repeat(64),now:now+6000}),null);
 assert.equal((await buyerEditionPage(db,{id:token,now:now+6000})).state,"not-released");
 await decideEditorial(db,{invoiceId:a.id,state:"approved",reasonCode:"reviewed",now:now+6000});
 assert.equal(await createEditionCandidate(db,{id,campaignEnd:now,now:now+6001}),true);
 assert.equal((await buyerEditionPage(db,{id:token,now:now+6002})).state,"not-released");
 assert.ok(await sealEdition(db,id));
 const page=await buyerEditionPage(db,{id:token,now:now+7000});assert.equal(page.state,"available");assert.equal(page.entries.length,1);assert.deepEqual(Object.keys(page.entries[0]).sort(),["country","lang","message","name","position"]);
 assert.equal(await buyerEditionPage(db,{id:token,now:now+1805001}),null);
 await db.prepare("UPDATE shared_delivery_v16 SET state='hold' WHERE invoice_id=?").bind(a.id).run();assert.equal(await buyerEditionPage(db,{id:token,now:now+8000}),null);
 await db.prepare("UPDATE shared_delivery_v16 SET state='accepted' WHERE invoice_id=?").bind(a.id).run();assert.equal(await revokeEdition(db,id),true);
 assert.equal((await buyerEditionPage(db,{id:token,now:now+9000})).state,"not-released");raw.close();
});
test("owner transfer diagnostic is isolated, requires exact amount sender and window, and confirms once",async()=>{
 const {raw,db}=adapter();await initOwnerTransfer(db);
 const sender="b".repeat(40),tx="d".repeat(64),at=now+1000;
 await assert.rejects(()=>createOwnerTransfer(db,RECIPIENT,now));
 const row=await createOwnerTransfer(db,sender,now);
 const receipt={id:tx,blockNumber:1,blockTimeStamp:at,receipt:{result:"SUCCESS"},log:[{address:"a614f803b6fd780986a42c78ec9c7f77e6ded13c",topics:["ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef","0".repeat(24)+sender,"0".repeat(24)+RECIPIENT],data:(1000000n).toString(16).padStart(64,"0")}]};
 assert.equal(matchOwnerTransfer(row,receipt,tx),true);
 assert.equal(matchOwnerTransfer(row,{...receipt,blockTimeStamp:now-1},tx),false);
 assert.equal(matchOwnerTransfer(row,{...receipt,log:[{...receipt.log[0],data:(999999n).toString(16).padStart(64,"0")}]},tx),false);
 assert.equal(matchOwnerTransfer({...row,sender_hex:"c".repeat(40)},receipt,tx),false);
 assert.equal(await confirmOwnerTransfer(db,row,receipt,tx,at),true);
 assert.equal(await confirmOwnerTransfer(db,row,receipt,tx,at),false);
 assert.equal((await createOwnerTransfer(db,sender,at)).state,"confirmed");
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM sqlite_schema WHERE name='shared_invoices_v16'").get().n,0);raw.close();
});
test("owner KuCoin diagnostic matches net incoming amount without asserting sender ownership and records only once",async()=>{
 const {raw,db}=adapter();await initOwnerKucoin(db);
 const row=await createOwnerKucoin(db,now),tx="e".repeat(64),sender="c".repeat(40),at=now+1000;
 const receipt={id:tx,blockNumber:1,blockTimeStamp:at,receipt:{result:"SUCCESS"},log:[{address:"a614f803b6fd780986a42c78ec9c7f77e6ded13c",topics:["ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef","0".repeat(24)+sender,"0".repeat(24)+RECIPIENT],data:(2010000n).toString(16).padStart(64,"0")}]};
 assert.equal(matchOwnerKucoin(row,receipt,tx).sender_hex,sender);
 assert.equal(matchOwnerKucoin(row,{...receipt,blockTimeStamp:now-1},tx),null);
 assert.equal(matchOwnerKucoin(row,{...receipt,blockTimeStamp:row.expires_at+1},tx),null);
 assert.equal(matchOwnerKucoin(row,{...receipt,log:[{...receipt.log[0],data:(2000000n).toString(16).padStart(64,"0")}]},tx),null);
 assert.equal(await confirmOwnerKucoin(db,row,receipt,tx,"",at),false);
 assert.equal(await confirmOwnerKucoin(db,row,receipt,tx,"withdrawal-fixture",at),true);
 assert.equal(await confirmOwnerKucoin(db,row,receipt,tx,"withdrawal-fixture",at),false);
 assert.equal((await createOwnerKucoin(db,at)).state,"confirmed");
 assert.equal(raw.prepare("SELECT COUNT(*) n FROM sqlite_schema WHERE name='shared_invoices_v16'").get().n,0);raw.close();
});
test("new exchange audit protection is installed even when legacy triggers already exist",async()=>{const {raw,db}=adapter();raw.exec("CREATE TABLE legacy_audit_fixture(id INTEGER); CREATE TRIGGER exchange_approval_no_update_v5 BEFORE UPDATE ON legacy_audit_fixture BEGIN SELECT RAISE(ABORT,'legacy'); END; CREATE TRIGGER exchange_approval_no_delete_v5 BEFORE DELETE ON legacy_audit_fixture BEGIN SELECT RAISE(ABORT,'legacy'); END;");await initDirectLedger(db);await initShared(db);await initExchangeReview(db);for(const name of ["exchange_approval_no_update_v16","exchange_approval_no_delete_v16"])assert.equal(raw.prepare("SELECT tbl_name FROM sqlite_schema WHERE type='trigger' AND name=?").get(name).tbl_name,"exchange_review_approvals_v16");assert.equal(raw.prepare("SELECT tbl_name FROM sqlite_schema WHERE type='trigger' AND name='exchange_approval_no_update_v5'").get().tbl_name,"legacy_audit_fixture");raw.close();});

import {encodeBase58, getBytes, sha256} from "ethers";
import {bindBookReceiver,readBookReceiver} from "./book-receiver.mjs";
import worker from "./worker.mjs";
const fixtureAddress=(n)=>{
 const body=getBytes("0x41"+n.repeat(40));
 return encodeBase58(Uint8Array.from([...body,...getBytes(sha256(sha256(body))).slice(0,4)]));
};
const commercial=(address)=>({HUMANITY_BOOK_TRON_ADDRESS:address});
test("book receiver validates checksum and excludes the old donation address",()=>{
 const address=fixtureAddress("2"),r=readBookReceiver(commercial(address));
 assert.deepEqual(r,{address,hex:"2".repeat(40)});
 for(const v of [undefined,ADDRESS,address.slice(0,-1)+(address.endsWith("1")?"2":"1"),"invalid"])assert.equal(readBookReceiver(commercial(v)),null);
});
test("new receiver is immutable per ledger and cannot reinterpret old orders",async()=>{
 const {db}=adapter(), address=fixtureAddress("2");
 await initDirectLedger(db);await initShared(db);
 await assert.rejects(bindBookReceiver(db,{}),/unconfigured/);
 assert.equal((await bindBookReceiver(db,commercial(address))).address,address);
 await make(db,1);
 assert.equal((await bindBookReceiver(db,commercial(address))).address,address);
 await assert.rejects(bindBookReceiver(db,commercial(fixtureAddress("3"))),/mismatch/);
 const old=adapter().db;
 await initDirectLedger(old);await initShared(old);
 await make(old,2);
 await assert.rejects(bindBookReceiver(old,commercial(address)),/migration|review/);
});
test("new payment address drives signatures, receipt matching and scan destination",async()=>{
 const {db}=adapter(),address=fixtureAddress("2"),sender="b".repeat(40);
 await initDirectLedger(db);await initShared(db);
 const receiver=await bindBookReceiver(db,commercial(address));
 const q=await make(db,1);
 const ch=await createSharedChallenge(db,q.id,sender,"1".repeat(64),now+100,address);
 assert.ok(ch.message.includes("Recipient: "+address));assert.ok(!ch.message.includes(ADDRESS));
 assert.equal(await verifySharedChallenge(db,q.id,sig,async m=>m===ch.message?sender:"",hash,now+200,address),true);
 const tx="a".repeat(64), topic=h=>"0".repeat(24)+h;
 const log=h=>({address:"a614f803b6fd780986a42c78ec9c7f77e6ded13c",topics:["ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",topic(sender),topic(h)],data:q.amount.toString(16).padStart(64,"0")});
 const at=now+400, receipt={id:tx,blockNumber:1,blockTimeStamp:at,receipt:{result:"SUCCESS"},log:[log(RECIPIENT),log(receiver.hex)]};
 assert.deepEqual(extractSharedEvents(receipt,tx,receiver.hex).map(e=>e.log_index),[1]);
 const start=now-1000;
 const token=(()=>{const u=new URL(scanURL({from:now,to:now+5}));return u.searchParams.get("contract_address")})();
 const state=await scanOne(db,{receiver,start,now:now+3600000,leaseId:"a".repeat(64),fetchPage:async url=>{
  assert.equal(new URL(url).pathname.split("/")[3],address);
  return {success:true,data:[{type:"Transfer",transaction_id:tx,block_timestamp:at,to:address,token_info:{address:token}}]};
 },fetchReceipt:async id=>{assert.equal(id,tx);return receipt}});
 assert.equal(state,"window");
 assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM shared_events_v16").first()).n,1);
 assert.equal((await db.prepare("SELECT state FROM shared_invoices_v16 WHERE id=?").bind(q.id).first()).state,"paid");
});
test("a valid book receiver does not open the public checkout or expose the address alone",async()=>{
 const address=fixtureAddress("2");
 const p=await worker.fetch(new Request("https://onehumanitybook.com/shared-checkout"),commercial(address));
 assert.equal(p.status,503);
 const body=await p.text();
 assert.match(body,/Checkout is closed/);assert.ok(!body.includes(address));
});

test("buyer routes exercise verified OTP, invoice, branded delivery and closed launch toggles (no external calls)",async()=>{
 const {raw,db}=adapter();const address=fixtureAddress("2"),recipient="2".repeat(40);
 const date=new Date(Date.now()-86400000).toISOString().slice(0,10)+"T00:00:00Z";
 const env={...commercial(address),DB:db,
  BROWSER:{quickAction:async(kind,p)=>{assert.equal(kind,"pdf");assert.match(p.html,/Staging Reader/);return new Response("%PDF-"+ "X".repeat(1400));}},
  HUMANITY_BOOK_SERVICE:"approved-retain-paid-order-service",
  HUMANITY_BOOK_SALES:"approved-open-book-sales",
  HUMANITY_BOOK_VERIFIED_RECEIVER:address,
  HUMANITY_MERCHANT_APPROVAL:"verified-merchant-and-withdrawal",
  HUMANITY_CAMPAIGN_START_UTC:date,
  HUMANITY_TERMS_VERSION:"test-only",
  HUMANITY_FINAL_TERMS_EN:"Test terms only. ".repeat(24),
  HUMANITY_FINAL_TERMS_AR:"شروط وهمية للاختبار فقط. ".repeat(24),
  HUMANITY_REGISTRATION_SECRET:"A".repeat(64),
  TRON_GRID_API_KEY:"fixture",RESEND_API_KEY:"fixture",TURNSTILE_SECRET_KEY:"fixture"
 };
 const host="https://onehumanitybook.com", domain=host.slice(8);
 const web=(path,body,cookie,config=env)=>worker.fetch(new Request(host+path,body?{method:"POST",headers:{Origin:host,"CF-Connecting-IP":"192.0.2.1",...(cookie?{Cookie:cookie}:{})},body:new URLSearchParams(body)}:{}),config);
 let otp=null,transfer=null;const mail=[];
 const orig=globalThis.fetch;
 globalThis.fetch=async(url,opts)=>{
  if(String(url).endsWith("/siteverify"))return Response.json({success:true,hostname:domain,action:opts.body.get("response")});
  if(String(url)==="https://api.resend.com/emails"){
   const msg=JSON.parse(opts.body);mail.push(msg);
   if(!msg.attachments)otp=msg.text.match(/\b\d{8}\b/)?.[0]||otp;
   return Response.json({id:"mock-mail-"+mail.length});
  }
  if(String(url).endsWith("/gettransactioninfobyid")){
   assert.equal(JSON.parse(opts.body).value,transfer.id);return Response.json(transfer);
  }
  throw Error("External request blocked by test");
 };
 try{
  const paused={...env,HUMANITY_BOOK_SALES:""};
  assert.equal((await (await web("/api/status",null,null,paused)).json()).checkoutEnabled,false);
  assert.equal((await web("/shared-checkout",null,null,paused)).status,503);
  assert.equal((await (await web("/api/status")).json()).checkoutEnabled,true);
  const form=await (await web("/buy?lang=en")).text();assert.match(form,/Send verification code/);assert.ok(!form.includes(address));
  const signup=await web("/api/commercial-registration/start",{"cf-turnstile-response":"commercial_start",terms_version:"test-only",name:"Staging Reader",country:"Fixture",message:"Test document",email:"staging@example.invalid",lang:"en",publication:"yes",terms:"yes"});
  assert.equal(signup.status,200,await signup.clone().text());assert.match(otp,/^\d{8}$/);
  const cookie=signup.headers.get("Set-Cookie").split(";")[0];
  const verified=await web("/api/commercial-registration/verify",{ "cf-turnstile-response":"commercial_verify",code:otp },cookie);
  assert.equal(verified.status,200,await verified.clone().text());
  const q1=await web("/api/shared-checkout/create",{"cf-turnstile-response":"commercial_invoice",precision:"6",confirm:"yes"},cookie);
  assert.equal(q1.status,200,await q1.clone().text());const invoice=await q1.json();assert.equal(invoice.payment_address,null);
  const wallet=Wallet.createRandom(), sender=wallet.address.slice(2).toLowerCase();const body=getBytes("0x41"+sender);
  const sendAddress=encodeBase58(Uint8Array.from([...body,...getBytes(sha256(sha256(body))).slice(0,4)]));
  const ch=await (await web("/api/shared-checkout/challenge",{sender:sendAddress},cookie)).json();assert.ok(ch.message.includes(address));
  const signature=wallet.signingKey.sign(keccak256(toUtf8Bytes("\x19TRON Signed Message:\n"+toUtf8Bytes(ch.message).length+ch.message))).serialized;
  const proof=await web("/api/shared-checkout/prove",{signature},cookie);assert.equal(proof.status,200,await proof.clone().text());
  const status=await (await web("/api/shared-checkout/status",{read:"yes"},cookie)).json();assert.equal(status.payment_address,address);
  const txid="c".repeat(64), topic=h=>"0".repeat(24)+h;
  await new Promise(r=>setTimeout(r,3));
  transfer={id:txid,blockNumber:16,blockTimeStamp:Date.now(),receipt:{result:"SUCCESS"},log:[{address:"a614f803b6fd780986a42c78ec9c7f77e6ded13c",topics:["ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",topic(sender),topic(recipient)],data:Math.round(Number(status.amount_usdt)*1e6).toString(16).padStart(64,"0")}]};
  const checked=await web("/api/shared-checkout/confirm",{txid},cookie);
  assert.equal(checked.status,200,await checked.clone().text());
  assert.equal((await checked.json()).status,"paid");
  let work;await worker.scheduled({},paused,{waitUntil:p=>{work=p}});await work;
  assert.equal(raw.prepare("SELECT state FROM shared_delivery_v16").get().state,"accepted");
  assert.equal(mail.filter(m=>m.attachments).length,1);
  const sent=mail.find(x=>x.attachments);assert.equal(sent.from,"The Book of Humanity <support@onehumanitybook.com>");assert.deepEqual(sent.to,["staging@example.invalid"]);
 }finally{globalThis.fetch=orig;raw.close();}
});
