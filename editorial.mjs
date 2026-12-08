// Moderation and editorial export. No public read or write endpoints.
// Editorial approval is separate from payment and does not authorize settlement.
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const states=new Set(["approved","rejected","needs-correction"]);
export async function initEditorial(db){
 await db.batch([
 db.prepare("CREATE TABLE IF NOT EXISTS editorial_decisions_v16(invoice_id TEXT PRIMARY KEY REFERENCES shared_invoices_v16(id),state TEXT NOT NULL CHECK(state IN ('approved','rejected','needs-correction')),reason_code TEXT NOT NULL,reviewed_at INTEGER NOT NULL)"),
 db.prepare("CREATE TABLE IF NOT EXISTS editorial_audit_v16(seq INTEGER PRIMARY KEY AUTOINCREMENT,invoice_id TEXT NOT NULL REFERENCES shared_invoices_v16(id),state TEXT NOT NULL,reason_code TEXT NOT NULL,reviewed_at INTEGER NOT NULL)"),
 db.prepare("CREATE INDEX IF NOT EXISTS editorial_audit_invoice_v16 ON editorial_audit_v16(invoice_id,seq)"),
 db.prepare("CREATE TRIGGER IF NOT EXISTS editorial_audit_no_update_v16 BEFORE UPDATE ON editorial_audit_v16 BEGIN SELECT RAISE(ABORT,'immutable audit'); END"),
 db.prepare("CREATE TRIGGER IF NOT EXISTS editorial_audit_no_delete_v16 BEFORE DELETE ON editorial_audit_v16 BEGIN SELECT RAISE(ABORT,'immutable audit'); END")]);
}
export async function decideEditorial(db,{invoiceId,state,reasonCode,now=Date.now()}){
 if(!uuid.test(invoiceId||"")||!states.has(state)||typeof reasonCode!=="string"||!/^[a-z0-9-]{2,60}$/.test(reasonCode)||!Number.isSafeInteger(now))throw Error("invalid decision");
 const result=await db.batch([
 db.prepare("INSERT INTO editorial_decisions_v16(invoice_id,state,reason_code,reviewed_at) SELECT id,?,?,? FROM shared_invoices_v16 WHERE id=? AND state='paid' ON CONFLICT(invoice_id) DO UPDATE SET state=excluded.state,reason_code=excluded.reason_code,reviewed_at=excluded.reviewed_at WHERE editorial_decisions_v16.reviewed_at<excluded.reviewed_at").bind(state,reasonCode,now,invoiceId),
 db.prepare("INSERT INTO editorial_audit_v16(invoice_id,state,reason_code,reviewed_at) SELECT invoice_id,state,reason_code,reviewed_at FROM editorial_decisions_v16 WHERE invoice_id=? AND state=? AND reason_code=? AND reviewed_at=? AND changes()=1").bind(invoiceId,state,reasonCode,now)]);
 return Number(result[0].meta?.changes)===1;
}
// Bounded cursor export of approved and paid contributions only. Never exports email,
// payment addresses, signatures, transaction IDs, or original customer identifiers.
export async function editorialPage(db,{after="",limit=100}={}){
 if(after!==""&&!uuid.test(after)||!Number.isInteger(limit)||limit<1||limit>100)throw Error("invalid page");
 const q=await db.prepare("SELECT d.id AS cursor,d.name,d.country,d.message,d.lang FROM editorial_decisions_v16 m JOIN shared_invoices_v16 i ON i.id=m.invoice_id JOIN direct_verified_drafts_v16 d ON d.id=i.id WHERE m.state='approved' AND i.state='paid' AND d.id>? ORDER BY d.id LIMIT ?").bind(after,limit).all();
 const rows=q.results||[];
 return {next:rows.length===limit?rows[rows.length-1].cursor:null,entries:rows.map(({name,country,message,lang})=>({name,country,message,lang}))};
}
