// Recovery is a separate short-lived authorization, never a payment approval.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hex64=/^[0-9a-f]{64}$/;
export async function initRecovery(db){
 await db.batch([
 db.prepare("CREATE TABLE IF NOT EXISTS shared_recovery_v15(id TEXT PRIMARY KEY,invoice_id TEXT NOT NULL REFERENCES shared_invoices_v15(id),code_hash TEXT NOT NULL,ip_hash TEXT NOT NULL,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,state TEXT NOT NULL CHECK(state IN ('pending','sent','failed','used')))"),
 db.prepare("CREATE INDEX IF NOT EXISTS shared_recovery_invoice_v15 ON shared_recovery_v15(invoice_id,created_at)"),
 db.prepare("CREATE INDEX IF NOT EXISTS shared_recovery_ip_v15 ON shared_recovery_v15(ip_hash,created_at)"),
 db.prepare("CREATE TABLE IF NOT EXISTS shared_document_archive_v15(invoice_id TEXT PRIMARY KEY REFERENCES shared_invoices_v15(id),pdf_base64 TEXT NOT NULL,created_at INTEGER NOT NULL)")
 ]);
}
export async function reserveRecovery(db,{id,invoiceId,email,codeHash,ipHash,now}){
 if(!hex64.test(id)||!uuid.test(invoiceId)||!hex64.test(codeHash)||!hex64.test(ipHash)||typeof email!=="string"||email.length>254||!Number.isSafeInteger(now))throw Error("invalid recovery");
 // Bound send volume and only email a verified buyer. No customer-supplied recipient is used.
 const q=await db.prepare("INSERT OR IGNORE INTO shared_recovery_v15(id,invoice_id,code_hash,ip_hash,created_at,expires_at,state) SELECT ?,i.id,?,?,?,?,'pending' FROM shared_invoices_v15 i JOIN direct_verified_drafts_v15 d ON d.id=i.id JOIN shared_document_archive_v15 a ON a.invoice_id=i.id WHERE i.id=? AND d.email=? AND i.state='paid' AND EXISTS(SELECT 1 FROM shared_delivery_v15 f WHERE f.invoice_id=i.id AND f.state IN ('sending','accepted','unknown')) AND (SELECT COUNT(*) FROM shared_recovery_v15 WHERE invoice_id=i.id AND created_at>=?)<3 AND (SELECT COUNT(*) FROM shared_recovery_v15 WHERE ip_hash=? AND created_at>=?)<10 AND (SELECT COUNT(*) FROM shared_recovery_v15 WHERE created_at>=?)<100").bind(id,codeHash,ipHash,now,now+600000,invoiceId,email,now-3600000,ipHash,now-3600000,now-3600000).run();
 if(Number(q.meta?.changes)!==1)return null;
 return db.prepare("SELECT d.email,d.lang FROM shared_recovery_v15 r JOIN direct_verified_drafts_v15 d ON d.id=r.invoice_id WHERE r.id=?").bind(id).first();
}
export async function markRecoverySent(db,id,accepted){
 if(!hex64.test(id))throw Error("invalid recovery");
 await db.prepare("UPDATE shared_recovery_v15 SET state=? WHERE id=? AND state='pending'").bind(accepted?"sent":"failed",id).run();
}
export async function consumeRecovery(db,{id,codeHash,now}){
 if(!hex64.test(id)||!hex64.test(codeHash)||!Number.isSafeInteger(now))return null;
 const q=await db.prepare("UPDATE shared_recovery_v15 SET attempts=attempts+1,state=CASE WHEN code_hash=? THEN 'used' ELSE state END WHERE id=? AND state='sent' AND expires_at>=? AND attempts<5 AND EXISTS(SELECT 1 FROM shared_invoices_v15 i JOIN shared_document_archive_v15 a ON a.invoice_id=i.id JOIN shared_delivery_v15 f ON f.invoice_id=i.id WHERE i.id=shared_recovery_v15.invoice_id AND i.state='paid' AND f.state IN ('sending','accepted','unknown')) RETURNING invoice_id,state").bind(codeHash,id,now).first();
 if(q?.state!=="used")return null;
 return db.prepare("SELECT a.pdf_base64,a.invoice_id FROM shared_document_archive_v15 a JOIN shared_invoices_v15 i ON i.id=a.invoice_id JOIN shared_delivery_v15 f ON f.invoice_id=i.id WHERE a.invoice_id=? AND i.state='paid' AND f.state IN ('sending','accepted','unknown')").bind(q.invoice_id).first();
}
