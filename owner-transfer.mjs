// Owner's own-wallet transfer diagnostic. Never touches commercial orders or entitlements.
import {extractSharedEvents,RECIPIENT} from "./shared-wallet.mjs";
export const TEST_AMOUNT=1000000;
const hex40=/^[0-9a-f]{40}$/,hex64=/^[0-9a-f]{64}$/;
export async function initOwnerTransfer(db){
 await db.prepare("CREATE TABLE IF NOT EXISTS owner_transfer_v13(id INTEGER PRIMARY KEY CHECK(id=1),sender_hex TEXT NOT NULL,issued_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,txid TEXT UNIQUE,state TEXT NOT NULL CHECK(state IN ('waiting','confirmed','rendering','render_error','sending','accepted','unknown','review')),updated_at INTEGER NOT NULL)").run();
}
export async function createOwnerTransfer(db,sender,now){
 if(!hex40.test(sender)||sender===RECIPIENT||!Number.isSafeInteger(now))throw Error("invalid sender");
 await db.prepare("INSERT OR IGNORE INTO owner_transfer_v13(id,sender_hex,issued_at,expires_at,state,updated_at) VALUES(1,?,?,?,'waiting',?)").bind(sender,now,now+3600000,now).run();
 return db.prepare("SELECT * FROM owner_transfer_v13 WHERE id=1").first();
}
export function matchOwnerTransfer(row,receipt,txid){
 if(row?.state!=="waiting"||!hex40.test(row.sender_hex)||row.sender_hex===RECIPIENT||!hex64.test(txid))return false;
 const events=extractSharedEvents(receipt,txid);
 return events.length===1&&events[0].amount===TEST_AMOUNT&&events[0].sender_hex===row.sender_hex&&events[0].block_time>=row.issued_at&&events[0].block_time<=row.expires_at;
}
export async function confirmOwnerTransfer(db,row,receipt,txid,now){
 if(!matchOwnerTransfer(row,receipt,txid))return false;
 const q=await db.prepare("UPDATE owner_transfer_v13 SET state='confirmed',txid=?,updated_at=? WHERE id=1 AND state='waiting' AND sender_hex=? AND issued_at=? AND expires_at=?").bind(txid,now,row.sender_hex,row.issued_at,row.expires_at).run();
 return Number(q.meta?.changes)===1;
}
