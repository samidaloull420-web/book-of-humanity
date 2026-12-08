// Private receipt intake. A receipt is evidence for review, never proof of payment ownership.
// No attachment is executed or rendered inline, and no customer data is sent in owner alerts.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hex64=/^[0-9a-f]{64}$/;
export const MAX_RECEIPT_BYTES=400000;
export function receiptType(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<16||bytes.length>MAX_RECEIPT_BYTES)return null;
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.at(-2)===255&&bytes.at(-1)===217)return "image/jpeg";
 if([137,80,78,71,13,10,26,10].every((x,i)=>bytes[i]===x)&&[73,69,78,68,174,66,96,130].every((x,i)=>bytes[bytes.length-8+i]===x))return "image/png";
 return null;
}
export async function initReceiptIntake(db){
 await db.batch([
 db.prepare("CREATE TABLE IF NOT EXISTS receipt_intake_v16(serial INTEGER PRIMARY KEY AUTOINCREMENT,invoice_id TEXT NOT NULL UNIQUE REFERENCES shared_invoices_v16(id),txid TEXT NOT NULL,digest TEXT NOT NULL UNIQUE,mime TEXT NOT NULL CHECK(mime IN ('image/png','image/jpeg')),image_base64 TEXT NOT NULL,created_at INTEGER NOT NULL,alert_state TEXT NOT NULL DEFAULT 'pending' CHECK(alert_state IN ('pending','sending','accepted','unknown','review')),alert_at INTEGER NOT NULL DEFAULT 0)"),
 db.prepare("CREATE INDEX IF NOT EXISTS receipt_intake_tx_v16 ON receipt_intake_v16(txid)"),
 db.prepare("CREATE INDEX IF NOT EXISTS receipt_intake_alert_v16 ON receipt_intake_v16(alert_state,serial)")
 ]);
}
export async function submitReceipt(db,{invoiceId,txid,digest,mime,base64,now}){
 if(!uuid.test(invoiceId)||!hex64.test(txid)||!hex64.test(digest)||!["image/png","image/jpeg"].includes(mime)||typeof base64!=="string"||base64.length>Math.ceil(MAX_RECEIPT_BYTES/3)*4||base64.length<20||!Number.isSafeInteger(now))throw Error("invalid receipt");
 const q=await db.prepare("INSERT OR IGNORE INTO receipt_intake_v16(invoice_id,txid,digest,mime,image_base64,created_at) SELECT id,?,?,?,?,? FROM shared_invoices_v16 WHERE id=? AND state IN ('waiting','review','paid')").bind(txid,digest,mime,base64,now,invoiceId).run();
 const row=await db.prepare("SELECT serial,txid,digest FROM receipt_intake_v16 WHERE invoice_id=?").bind(invoiceId).first();
 if(!row||row.txid!==txid||row.digest!==digest)return {status:"review-required"};
 return {status:"receipt-received-not-payment-confirmed",serial:row.serial,created:Number(q.meta?.changes)===1};
}
export async function receiptQueue(db,limit=30){
 if(!Number.isInteger(limit)||limit<1||limit>100)throw Error("limit");
 const q=await db.prepare("SELECT r.serial,r.invoice_id,r.txid,r.digest,r.created_at,r.alert_state,i.amount,i.state AS invoice_state,(SELECT COUNT(*) FROM receipt_intake_v16 x WHERE x.txid=r.txid) AS claims FROM receipt_intake_v16 r JOIN shared_invoices_v16 i ON i.id=r.invoice_id ORDER BY r.serial DESC LIMIT ?").bind(limit).all();
 return q.results||[];
}
export async function claimReceiptAlert(db,now){
 await db.prepare("UPDATE receipt_intake_v16 SET alert_state='unknown' WHERE alert_state='sending' AND alert_at<?").bind(now-600000).run();
 return db.prepare("UPDATE receipt_intake_v16 SET alert_state='sending',alert_at=? WHERE serial=(SELECT serial FROM receipt_intake_v16 WHERE alert_state='pending' ORDER BY serial LIMIT 1) AND alert_state='pending' RETURNING serial,invoice_id").bind(now).first();
}
export async function finishReceiptAlert(db,serial,state,now){
 if(!["accepted","unknown","review"].includes(state))throw Error("alert state");
 await db.prepare("UPDATE receipt_intake_v16 SET alert_state=?,alert_at=? WHERE serial=? AND alert_state='sending'").bind(state,now,serial).run();
}
