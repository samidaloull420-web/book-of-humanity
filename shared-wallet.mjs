// Shared recipient, reserved exact net amount, no sender-wallet requirement.
// Isolated staging. No public payment instructions or fund movement.
import {humanityCampaignPrice} from "./campaign-pricing.mjs";
const CONTRACT="a614f803b6fd780986a42c78ec9c7f77e6ded13c";
const TOPIC="ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
export const RECIPIENT="ed438cb602cacdae9e0d461cd2f31f19ad5456b9";
export const ADDRESS="TXbk4xLduGjzcDdqg5iyVkzxrxbbA7hMV1";
const hex=(v,n)=>typeof v==="string"&&v.length===n&&/^[0-9a-f]+$/i.test(v);
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
// Disjoint precision buckets. Never allocate a previously issued amount to another customer.
export function capacity(p){return Number.isInteger(p)&&p>=2&&p<=6?(p===2?10:9*10**(p-2)):0;}
export function amountFor(day,p,index){
 if(!Number.isInteger(day)||day<1||day>30||!Number.isInteger(index)||index<1||index>capacity(p))return null;
 const units=p===2?index:index+Math.floor((index-1)/9);
 return day*1000000-units*10**(6-p);
}
export function formatAmount(m){if(!Number.isSafeInteger(m)||m<=0)throw Error("amount");return (m/1000000).toFixed(6).replace(/0+$/,"").replace(/\.$/,"");}
export function sharedQuote(startUTC,now,p,index){
 if(!Number.isSafeInteger(now))return null;
 const campaign=humanityCampaignPrice(startUTC,now),amount=amountFor(campaign.day,p,index);
 if(campaign.state!=="scheduled-preview"||amount===null)return null;
 return {day:campaign.day,precision:p,ordinal:index,amount_microusd:amount,issued_at:now,expires_at:Math.min(now+3600000,Date.parse(campaign.endUTC))};
}
export const schema=[
 "CREATE TABLE IF NOT EXISTS shared_invoices_v3(id TEXT PRIMARY KEY REFERENCES direct_verified_drafts_v2(id),campaign_start TEXT NOT NULL,day INTEGER NOT NULL CHECK(day BETWEEN 1 AND 30),precision INTEGER NOT NULL CHECK(precision BETWEEN 2 AND 6),ordinal INTEGER NOT NULL,amount INTEGER NOT NULL UNIQUE CHECK(amount BETWEEN day*1000000-100000 AND day*1000000-1),issued_at INTEGER NOT NULL,expires_at INTEGER NOT NULL CHECK(expires_at>issued_at),state TEXT NOT NULL DEFAULT 'waiting' CHECK(state IN ('waiting','paid','review')),UNIQUE(day,precision,ordinal))",
 "CREATE TABLE IF NOT EXISTS shared_events_v3(event_id TEXT PRIMARY KEY,txid TEXT NOT NULL,log_index INTEGER NOT NULL,amount INTEGER NOT NULL,block_time INTEGER NOT NULL,sender_hex TEXT NOT NULL,invoice_id TEXT REFERENCES shared_invoices_v3(id),disposition TEXT NOT NULL CHECK(disposition IN ('matched','unmatched','review')),UNIQUE(txid,log_index))",
 "CREATE TABLE IF NOT EXISTS shared_delivery_v3(invoice_id TEXT PRIMARY KEY REFERENCES shared_invoices_v3(id),event_id TEXT UNIQUE NOT NULL REFERENCES shared_events_v3(event_id),state TEXT NOT NULL CHECK(state IN ('pending','hold','rendering','sending','accepted','review','unknown')),created_at INTEGER NOT NULL)",
 "CREATE TRIGGER IF NOT EXISTS shared_quote_immutable_v3 BEFORE UPDATE OF id,campaign_start,day,precision,ordinal,amount,issued_at,expires_at ON shared_invoices_v3 BEGIN SELECT RAISE(ABORT,'immutable reservation'); END",
 "CREATE TRIGGER IF NOT EXISTS shared_quote_no_delete_v3 BEFORE DELETE ON shared_invoices_v3 BEGIN SELECT RAISE(ABORT,'never reuse amounts'); END",
 "CREATE TRIGGER IF NOT EXISTS shared_event_immutable_v3 BEFORE UPDATE ON shared_events_v3 BEGIN SELECT RAISE(ABORT,'immutable event'); END",
 "CREATE TRIGGER IF NOT EXISTS shared_event_no_delete_v3 BEFORE DELETE ON shared_events_v3 BEGIN SELECT RAISE(ABORT,'immutable event'); END"
];
export async function initShared(db){await db.batch(schema.map(q=>db.prepare(q)));}
export async function reserveShared(db,{draftId,termsVersion,startUTC,precision,now=Date.now()}){
 if(!uuid.test(draftId||"")||!capacity(precision)||!Number.isSafeInteger(now)||!termsVersion)throw Error("bad reservation");
 const existing=await db.prepare("SELECT i.* FROM shared_invoices_v3 i JOIN direct_verified_drafts_v2 d ON d.id=i.id WHERE i.id=? AND d.terms_version=?").bind(draftId,termsVersion).first();
 if(existing)return existing;
 const campaign=humanityCampaignPrice(startUTC,now);
 if(campaign.state!=="scheduled-preview")return null;
 // D1 serializes this single write statement; global UNIQUE(amount) is the final guard.
 const q=sharedQuote(startUTC,now,precision,1),step=10**(6-precision),limit=capacity(precision);
 const discount=precision===2?"n":"(n+CAST((n-1)/9 AS INTEGER))";
 await db.prepare("INSERT OR IGNORE INTO shared_invoices_v3(id,campaign_start,day,precision,ordinal,amount,issued_at,expires_at) SELECT d.id,?,?,?,n,?-"+discount+"*?,?,? FROM direct_verified_drafts_v2 d CROSS JOIN (SELECT COALESCE(MAX(ordinal),0)+1 n FROM shared_invoices_v3 WHERE day=? AND precision=?) WHERE d.id=? AND d.terms_version=? AND d.verified_at BETWEEN ? AND ? AND d.consent_at<=d.verified_at AND n<=? AND NOT EXISTS(SELECT 1 FROM direct_invoices_v2 WHERE draft_id=d.id)").bind(startUTC,campaign.day,precision,campaign.amountMicrousd,step,now,q.expires_at,campaign.day,precision,draftId,termsVersion,now-900000,now,limit).run();
 return await db.prepare("SELECT * FROM shared_invoices_v3 WHERE id=?").bind(draftId).first();
}
// Only call with a receipt independently fetched from a trusted solidified-state endpoint.
export function extractSharedEvents(receipt,txid){
 if(!hex(txid,64)||!hex(receipt?.id,64)||receipt.id.toLowerCase()!==txid.toLowerCase()||!Number.isSafeInteger(receipt.blockNumber)||receipt.blockNumber<=0||!Number.isSafeInteger(receipt.blockTimeStamp)||receipt.blockTimeStamp<=0||receipt.result==="FAILED"||receipt.receipt?.result!=="SUCCESS"||!Array.isArray(receipt.log))return [];
 const out=[];
 for(let i=0;i<receipt.log.length;i++){
  const l=receipt.log[i];
  if(l?.address?.toLowerCase?.()!==CONTRACT||!Array.isArray(l.topics)||l.topics[0]?.toLowerCase?.()!==TOPIC)continue;
  if(l.topics.length!==3||!hex(l.topics[1],64)||!hex(l.topics[2],64)||!hex(l.data,64)||!/^0{24}/.test(l.topics[1])||!/^0{24}/.test(l.topics[2]))throw Error("malformed transfer");
  if(l.topics[2].slice(24).toLowerCase()!==RECIPIENT)continue;
  const value=BigInt("0x"+l.data);
  if(value<=0n||value>BigInt(Number.MAX_SAFE_INTEGER))throw Error("invalid transfer amount");
  out.push({event_id:txid.toLowerCase()+":"+i,txid:txid.toLowerCase(),log_index:i,amount:Number(value),block_time:receipt.blockTimeStamp,sender_hex:l.topics[1].slice(24).toLowerCase()});
 }
 return out;
}
export function classifyShared(invoice,event){
 if(!invoice||invoice.amount!==event.amount||event.block_time<invoice.issued_at)return "unmatched";
 if(event.block_time>=invoice.expires_at||invoice.state!=="waiting")return "review";
 return "matched";
}
// Match globally by reserved amount, NOT by customer-supplied invoice ID or claimed sender.
// This permits shared exchange hot wallets. Exact amount cannot distinguish an accidental third-party transfer.
// Never treat unmatched transfers as successful, or auto-refund an exchange hot wallet.
export async function recordSharedEvent(db,e,now=Date.now()){
 if(!hex(e?.txid,64)||!Number.isSafeInteger(e.log_index)||e.log_index<0||e.event_id!==e.txid+":"+e.log_index||!Number.isSafeInteger(e.amount)||e.amount<=0||!Number.isSafeInteger(e.block_time)||!hex(e.sender_hex,40))throw Error("invalid event");
 const previous=await db.prepare("SELECT * FROM shared_events_v3 WHERE event_id=?").bind(e.event_id).first();
 if(previous){if(previous.amount!==e.amount||previous.block_time!==e.block_time||previous.sender_hex!==e.sender_hex)throw Error("conflicting event");return previous.disposition;}
 const q=db.prepare("INSERT OR IGNORE INTO shared_events_v3(event_id,txid,log_index,amount,block_time,sender_hex,invoice_id,disposition) SELECT ?,?,?,?,?,?,i.id,CASE WHEN i.id IS NULL OR ?<i.issued_at THEN 'unmatched' WHEN ?>=i.expires_at OR i.state<>'waiting' THEN 'review' ELSE 'matched' END FROM (SELECT 1) LEFT JOIN shared_invoices_v3 i ON i.amount=?").bind(e.event_id,e.txid,e.log_index,e.amount,e.block_time,e.sender_hex,e.block_time,e.block_time,e.amount);
 await db.batch([q,
 db.prepare("UPDATE shared_invoices_v3 SET state='paid' WHERE state='waiting' AND id=(SELECT invoice_id FROM shared_events_v3 WHERE event_id=? AND disposition='matched')").bind(e.event_id),
 db.prepare("INSERT OR IGNORE INTO shared_delivery_v3(invoice_id,event_id,state,created_at) SELECT i.id,e.event_id,'pending',? FROM shared_invoices_v3 i JOIN shared_events_v3 e ON e.invoice_id=i.id WHERE e.event_id=? AND e.disposition='matched' AND i.state='paid'").bind(now,e.event_id),
 db.prepare("UPDATE shared_invoices_v3 SET state='review' WHERE id=(SELECT invoice_id FROM shared_events_v3 WHERE event_id=? AND disposition='review')").bind(e.event_id),
 db.prepare("UPDATE shared_delivery_v3 SET state=CASE WHEN state IN ('pending','rendering') THEN 'hold' ELSE 'review' END WHERE invoice_id=(SELECT invoice_id FROM shared_events_v3 WHERE event_id=? AND disposition='review') AND state NOT IN ('hold','review')").bind(e.event_id)]);
 return (await db.prepare("SELECT disposition FROM shared_events_v3 WHERE event_id=?").bind(e.event_id).first()).disposition;
}
