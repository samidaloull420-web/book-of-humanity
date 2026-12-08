// Operator-only exchange reconciliation. No customer can authorize a settlement.
// A trusted operator must independently verify platform-issued withdrawal evidence.
// Screenshot, public txid or claimed reference alone is insufficient.
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const hex64=/^[a-f0-9]{64}$/;
export async function initExchangeReview(db){
 await db.batch([
 db.prepare("CREATE TABLE IF NOT EXISTS exchange_review_approvals_v16(invoice_id TEXT PRIMARY KEY REFERENCES shared_invoices_v16(id),event_id TEXT NOT NULL UNIQUE REFERENCES shared_events_v16(event_id),provider TEXT NOT NULL,withdrawal_ref TEXT NOT NULL,evidence_digest TEXT NOT NULL UNIQUE,approved_at INTEGER NOT NULL,UNIQUE(provider,withdrawal_ref))"),
 db.prepare("CREATE TRIGGER IF NOT EXISTS exchange_approval_no_update_v16 BEFORE UPDATE ON exchange_review_approvals_v16 BEGIN SELECT RAISE(ABORT,'immutable approval'); END"),
 db.prepare("CREATE TRIGGER IF NOT EXISTS exchange_approval_no_delete_v16 BEFORE DELETE ON exchange_review_approvals_v16 BEGIN SELECT RAISE(ABORT,'immutable approval'); END")
 ]);
}
export async function exchangeReviewQueue(db,limit=30){
 if(!Number.isInteger(limit)||limit<1||limit>100)throw Error("bad limit");
 const q=await db.prepare("SELECT c.invoice_id,c.txid,c.provider,c.withdrawal_ref,c.submitted_at,e.event_id,e.amount,e.block_time,i.issued_at,i.expires_at,i.state AS invoice_state FROM shared_exchange_claims_v16 c JOIN shared_invoices_v16 i ON i.id=c.invoice_id LEFT JOIN shared_events_v16 e ON e.txid=c.txid AND e.invoice_id=i.id AND e.amount=i.amount LEFT JOIN exchange_review_approvals_v16 a ON a.invoice_id=i.id WHERE c.state='review' AND a.invoice_id IS NULL AND i.state IN ('waiting','review') ORDER BY c.submitted_at LIMIT ?").bind(limit).all();
 return q.results||[];
}
// Only callable by the trusted operator after independent verification.
// This module cannot independently verify the platform evidence.
export async function approveExchangeReview(db,{invoiceId,eventId,evidenceDigest,now=Date.now()}){
 if(!uuid.test(invoiceId||"")||typeof eventId!=="string"||!(/^[a-f0-9]{64}:[0-9]{1,8}$/.test(eventId))||!hex64.test(evidenceDigest||"")||!Number.isSafeInteger(now))throw Error("bad approval");
 const prior=await db.prepare("SELECT event_id,evidence_digest FROM exchange_review_approvals_v16 WHERE invoice_id=?").bind(invoiceId).first();
 if(prior)return prior.event_id===eventId&&prior.evidence_digest===evidenceDigest?"already-approved":"conflict";
 // Only exact, timely confirmed deposits with a corresponding claim qualify.
 // Any duplicate deposits, existing deliveries or conflicting claims block approval.
 const q=await db.batch([
 db.prepare("INSERT OR IGNORE INTO exchange_review_approvals_v16(invoice_id,event_id,provider,withdrawal_ref,evidence_digest,approved_at) SELECT i.id,e.event_id,c.provider,c.withdrawal_ref,?,? FROM shared_invoices_v16 i JOIN shared_events_v16 e ON e.invoice_id=i.id JOIN shared_exchange_claims_v16 c ON c.invoice_id=i.id AND c.txid=e.txid WHERE i.id=? AND e.event_id=? AND i.state='review' AND c.state='review' AND e.disposition='candidate' AND e.amount=i.amount AND e.block_time>=i.issued_at AND e.block_time<i.expires_at AND c.submitted_at<=? AND NOT EXISTS(SELECT 1 FROM shared_delivery_v16 f WHERE f.invoice_id=i.id OR f.event_id=e.event_id) AND (SELECT COUNT(*) FROM shared_events_v16 x WHERE x.invoice_id=i.id AND x.disposition IN ('candidate','review','authenticated'))=1 AND (SELECT COUNT(*) FROM shared_exchange_claims_v16 x WHERE x.txid=e.txid AND x.state='review')=1").bind(evidenceDigest,now,invoiceId,eventId,now),
 db.prepare("UPDATE shared_invoices_v16 SET state='paid' WHERE id=? AND state='review' AND EXISTS(SELECT 1 FROM exchange_review_approvals_v16 a WHERE a.invoice_id=? AND a.event_id=? AND a.evidence_digest=? AND a.approved_at=?)").bind(invoiceId,invoiceId,eventId,evidenceDigest,now),
 db.prepare("INSERT OR IGNORE INTO shared_delivery_v16(invoice_id,event_id,state,created_at,updated_at) SELECT i.id,a.event_id,'pending',?,? FROM shared_invoices_v16 i JOIN exchange_review_approvals_v16 a ON a.invoice_id=i.id WHERE i.id=? AND i.state='paid' AND a.event_id=? AND a.evidence_digest=? AND a.approved_at=?").bind(now,now,invoiceId,eventId,evidenceDigest,now)
 ]);
 return Number(q[0].meta?.changes)===1&&Number(q[1].meta?.changes)===1&&Number(q[2].meta?.changes)===1?"approved":"not-eligible";
}
