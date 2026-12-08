// Staged direct-payment ledger. No public route, wallet secret, signing or fund movement.
// All timestamps here are Unix milliseconds. A quote is fixed when reserved.
import {humanityCampaignPrice} from "./campaign-pricing.mjs";
import {matchDedicatedReceipt} from "./dedicated-payments.mjs";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hex40=/^[0-9a-f]{40}$/;
const hex64=/^[0-9a-f]{64}$/;
export function quoteDirectOrder(startUTC,now=Date.now(),ttl=3600000){
 if(!Number.isSafeInteger(now)||now<0||!Number.isSafeInteger(ttl)||ttl<60000||ttl>3600000)return null;
 const p=humanityCampaignPrice(startUTC,now);
 if(p.state!=="scheduled-preview")return null;
 return {campaign_start:startUTC,campaign_day:p.day,amount_microusd:p.amountMicrousd,issued_at:now,expires_at:Math.min(now+ttl,Date.parse(p.endUTC))};
}
export const directSchema=[
 "CREATE TABLE IF NOT EXISTS direct_verified_drafts_v16(id TEXT PRIMARY KEY,session_hash TEXT NOT NULL UNIQUE,email TEXT NOT NULL,name TEXT NOT NULL,country TEXT NOT NULL,message TEXT NOT NULL,lang TEXT NOT NULL CHECK(lang IN ('ar','en')),terms_version TEXT NOT NULL,consent_at INTEGER NOT NULL,verified_at INTEGER NOT NULL)",
 "CREATE TABLE IF NOT EXISTS direct_invoices_v16(slot INTEGER PRIMARY KEY AUTOINCREMENT CHECK(slot<2147483648),draft_id TEXT NOT NULL UNIQUE REFERENCES direct_verified_drafts_v16(id),campaign_start TEXT NOT NULL,campaign_day INTEGER NOT NULL CHECK(campaign_day BETWEEN 1 AND 34),amount_microusd INTEGER NOT NULL CHECK(amount_microusd=(campaign_day+9)*1000000),issued_at INTEGER NOT NULL,expires_at INTEGER NOT NULL CHECK(expires_at>issued_at),wallet_id TEXT NOT NULL,destination_hex TEXT UNIQUE,pay_address TEXT UNIQUE,state TEXT NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','unpaid','partial','paid','review')),received INTEGER NOT NULL DEFAULT 0 CHECK(received>=0),UNIQUE(slot,destination_hex))",
 "CREATE TABLE IF NOT EXISTS direct_events_v16(event_id TEXT PRIMARY KEY,slot INTEGER NOT NULL,destination_hex TEXT NOT NULL,txid TEXT NOT NULL,log_index INTEGER NOT NULL,amount INTEGER NOT NULL CHECK(amount>0 AND amount<=1000000000000),block_time INTEGER NOT NULL,UNIQUE(txid,log_index),FOREIGN KEY(slot,destination_hex) REFERENCES direct_invoices_v16(slot,destination_hex))",
 "CREATE TABLE IF NOT EXISTS direct_delivery_v16(slot INTEGER PRIMARY KEY REFERENCES direct_invoices_v16(slot),state TEXT NOT NULL CHECK(state IN ('pending','rendering','sending','accepted','hold','review','unknown')),created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL)",
 "CREATE TRIGGER IF NOT EXISTS direct_invoice_price_immutable_v16 BEFORE UPDATE OF draft_id,campaign_start,campaign_day,amount_microusd,issued_at,expires_at,wallet_id ON direct_invoices_v16 BEGIN SELECT RAISE(ABORT,'immutable quote'); END",
 "CREATE TRIGGER IF NOT EXISTS direct_invoice_address_immutable_v16 BEFORE UPDATE OF destination_hex,pay_address ON direct_invoices_v16 WHEN OLD.destination_hex IS NOT NULL OR OLD.pay_address IS NOT NULL BEGIN SELECT RAISE(ABORT,'immutable address'); END",
 "CREATE TRIGGER IF NOT EXISTS direct_event_immutable_update_v16 BEFORE UPDATE ON direct_events_v16 BEGIN SELECT RAISE(ABORT,'immutable event'); END",
 "CREATE TRIGGER IF NOT EXISTS direct_event_immutable_delete_v16 BEFORE DELETE ON direct_events_v16 BEGIN SELECT RAISE(ABORT,'immutable event'); END",
 "CREATE INDEX IF NOT EXISTS direct_events_slot_v16 ON direct_events_v16(slot)",
 "CREATE INDEX IF NOT EXISTS direct_delivery_state_v16 ON direct_delivery_v16(state,created_at)"
];
export async function assertLegacyCommercialEmpty(db){
 // Never start a new price epoch if older commercial records exist. Preserve all old tables.
 for(const table of ["direct_verified_drafts_v2","direct_invoices_v2","shared_invoices_v3","shared_events_v3","direct_verified_drafts_v15","direct_invoices_v15","shared_invoices_v15","shared_events_v15"]){
  if(await db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name=?").bind(table).first()){
   if(await db.prepare("SELECT 1 AS present FROM "+table+" LIMIT 1").first())throw Error("legacy-commercial-records-require-migration");
  }
 }
}
export async function initDirectLedger(db){await assertLegacyCommercialEmpty(db);await db.batch(directSchema.map(sql=>db.prepare(sql)));}
export async function reserveDirectInvoice(db,{draftId,termsVersion,startUTC,walletId,now=Date.now()}){
 if(!uuid.test(draftId||"")||!/^[a-zA-Z0-9._-]{1,64}$/.test(termsVersion||"")||!hex64.test(walletId||""))throw Error("invalid-reservation");
 const q=quoteDirectOrder(startUTC,now);
 if(!q)return null;
 // Only a verified draft with current consent can receive an invoice. Repeated requests reuse the old quote.
 await db.prepare("INSERT OR IGNORE INTO direct_invoices_v16(draft_id,campaign_start,campaign_day,amount_microusd,issued_at,expires_at,wallet_id) SELECT id,?,?,?,?,?,? FROM direct_verified_drafts_v16 WHERE id=? AND terms_version=? AND verified_at<=? AND verified_at>=? AND consent_at<=verified_at").bind(q.campaign_start,q.campaign_day,q.amount_microusd,q.issued_at,q.expires_at,walletId,draftId,termsVersion,now,now-900000).run();
 return await db.prepare("SELECT i.* FROM direct_invoices_v16 i JOIN direct_verified_drafts_v16 d ON d.id=i.draft_id WHERE i.draft_id=? AND d.terms_version=?").bind(draftId,termsVersion).first();
}
// Caller must derive and verify the address from an approved watch-only wallet and the reserved slot.
// No address is returned to a public customer by this module.
export async function bindDirectAddress(db,slot,walletId,derived,now=Date.now()){
 if(!Number.isSafeInteger(slot)||slot<1||slot>=2147483648||!hex64.test(walletId||"")||derived?.index!==slot||!hex40.test(derived.hex||"")||!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(derived.address||""))throw Error("invalid-address");
 await db.prepare("UPDATE direct_invoices_v16 SET destination_hex=?,pay_address=?,state='unpaid' WHERE slot=? AND wallet_id=? AND state='reserved' AND destination_hex IS NULL AND expires_at>?").bind(derived.hex,derived.address,slot,walletId,now).run();
 const row=await db.prepare("SELECT * FROM direct_invoices_v16 WHERE slot=? AND wallet_id=?").bind(slot,walletId).first();
 if(!row||row.destination_hex!==derived.hex||row.pay_address!==derived.address)throw Error("address-not-bound");
 return row;
}
// Trusted server-side solidity receipt only. Never pass a customer-supplied receipt here.
export async function settleDirectReceipt(db,slot,receipt,txid,now=Date.now()){
 if(!Number.isSafeInteger(slot)||slot<1||!Number.isSafeInteger(now))throw Error("invalid-settlement");
 const inv=await db.prepare("SELECT * FROM direct_invoices_v16 WHERE slot=?").bind(slot).first();
 if(!inv||inv.state==="reserved"||!inv.destination_hex)return {status:"not-ready"};
 const match=matchDedicatedReceipt(receipt,inv,txid);
 if(!["exact","partial","early-review","late-review","excess-review"].includes(match.status)||!match.events.length||match.events.length>20||match.events.some(e=>e.amount_microusd>1000000000000))return {status:match.status};
 const events=match.events.map(e=>db.prepare("INSERT OR IGNORE INTO direct_events_v16(event_id,slot,destination_hex,txid,log_index,amount,block_time) SELECT ?,slot,destination_hex,?,?,?,? FROM direct_invoices_v16 WHERE slot=? AND destination_hex=? AND state<>'reserved'").bind(e.event_id,e.txid,e.log_index,e.amount_microusd,e.block_time,slot,inv.destination_hex));
 const conflicts=match.events.map(e=>db.prepare("UPDATE direct_invoices_v16 SET state='review' WHERE slot=? AND NOT EXISTS(SELECT 1 FROM direct_events_v16 WHERE event_id=? AND slot=? AND destination_hex=? AND amount=? AND block_time=?)").bind(slot,e.event_id,slot,inv.destination_hex,e.amount_microusd,e.block_time));
 await db.batch([...events,...conflicts,
 db.prepare("UPDATE direct_invoices_v16 SET received=COALESCE((SELECT SUM(amount) FROM direct_events_v16 WHERE slot=direct_invoices_v16.slot),0) WHERE slot=?").bind(slot),
 db.prepare("UPDATE direct_invoices_v16 SET state=CASE WHEN state='review' OR received>amount_microusd OR EXISTS(SELECT 1 FROM direct_events_v16 WHERE slot=direct_invoices_v16.slot AND (block_time<issued_at OR block_time>expires_at)) THEN 'review' WHEN received=amount_microusd THEN 'paid' WHEN received>0 THEN 'partial' ELSE 'unpaid' END WHERE slot=?").bind(slot),
 db.prepare("INSERT OR IGNORE INTO direct_delivery_v16(slot,state,created_at,updated_at) SELECT slot,'pending',?,? FROM direct_invoices_v16 WHERE slot=? AND state='paid'").bind(now,now,slot),
 db.prepare("UPDATE direct_delivery_v16 SET state=CASE WHEN state IN ('pending','rendering') THEN 'hold' ELSE 'review' END,updated_at=? WHERE slot=? AND state NOT IN ('hold','review') AND EXISTS(SELECT 1 FROM direct_invoices_v16 WHERE slot=? AND state='review')").bind(now,slot,slot)]);
 const row=await db.prepare("SELECT state,received FROM direct_invoices_v16 WHERE slot=?").bind(slot).first();
 return {status:row.state,received_microusd:row.received};
}
