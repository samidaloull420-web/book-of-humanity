// Private buyer access to sealed content after email recovery. No public edition or payment approval.
const hex64=/^[0-9a-f]{64}$/;
export async function initEditionAccess(db){
 await db.batch([
 db.prepare("CREATE TABLE IF NOT EXISTS edition_access_v15(id TEXT PRIMARY KEY,recovery_id TEXT NOT NULL UNIQUE REFERENCES shared_recovery_v15(id),invoice_id TEXT NOT NULL REFERENCES shared_invoices_v15(id),created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL)"),
 db.prepare("CREATE INDEX IF NOT EXISTS edition_access_expiry_v15 ON edition_access_v15(expires_at)")
 ]);
}
// Only invoked after consumeRecovery validates the OTP in the same request.
export async function grantEditionAccess(db,{id,recoveryId,codeHash,now}){
 if(!hex64.test(id)||!hex64.test(recoveryId)||!hex64.test(codeHash)||!Number.isSafeInteger(now))throw Error("invalid grant");
 const q=await db.prepare("INSERT OR IGNORE INTO edition_access_v15(id,recovery_id,invoice_id,created_at,expires_at) SELECT ?,r.id,r.invoice_id,?,? FROM shared_recovery_v15 r JOIN shared_invoices_v15 i ON i.id=r.invoice_id JOIN shared_delivery_v15 f ON f.invoice_id=i.id WHERE r.id=? AND r.code_hash=? AND r.state='used' AND r.expires_at>=? AND i.state='paid' AND f.state IN ('sending','accepted','unknown')").bind(id,now,now+1800000,recoveryId,codeHash,now).run();
 return Number(q.meta?.changes)===1;
}
export async function buyerEditionPage(db,{id,after=0,now=Date.now(),limit=20}){
 if(!hex64.test(id)||!Number.isSafeInteger(now)||!Number.isSafeInteger(after)||after<0||!Number.isInteger(limit)||limit<1||limit>50)return null;
 const auth="FROM edition_access_v15 a JOIN shared_invoices_v15 i ON i.id=a.invoice_id JOIN shared_delivery_v15 f ON f.invoice_id=i.id WHERE a.id=? AND a.expires_at>=? AND i.state='paid' AND f.state IN ('sending','accepted','unknown')";
 if(!await db.prepare("SELECT 1 "+auth).bind(id,now).first())return null;
 const m=await db.prepare("SELECT id,entry_count,sha256 FROM edition_manifest_v15 WHERE state='sealed'").first();
 if(!m)return {state:"not-released"};
 const q=await db.prepare("SELECT e.position,e.name,e.country,e.message,e.lang,m.entry_count,m.sha256 FROM edition_entries_v15 e JOIN edition_manifest_v15 m ON m.id=e.edition_id WHERE m.id=? AND m.state='sealed' AND e.position>? AND EXISTS(SELECT 1 "+auth+") ORDER BY e.position LIMIT ?").bind(m.id,after,id,now,limit).all();
 const rows=q.results||[];
 if(!rows.length&&after<m.entry_count)return {state:"not-released"};
 return {state:"available",total:m.entry_count,sha256:m.sha256,entries:rows.map(({position,name,country,message,lang})=>({position,name,country,message,lang})),next:rows.length&&rows.at(-1).position<m.entry_count?rows.at(-1).position:null};
}
