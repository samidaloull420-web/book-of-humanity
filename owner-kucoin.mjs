// Owner-only KuCoin withdrawal diagnostic. Chain matching is not exchange account ownership proof.
import {extractSharedEvents,RECIPIENT} from "./shared-wallet.mjs";
export const KUCOIN_TEST_AMOUNT=2010000;
const hex64=/^[0-9a-f]{64}$/;
export async function initOwnerKucoin(db){
 await db.prepare("CREATE TABLE IF NOT EXISTS owner_kucoin_v14(id INTEGER PRIMARY KEY CHECK(id=1),issued_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,txid TEXT UNIQUE,withdrawal_ref TEXT,observed_sender TEXT,state TEXT NOT NULL CHECK(state IN ('waiting','confirmed','rendering','render_error','sending','accepted','unknown','review')),updated_at INTEGER NOT NULL)").run();
}
export async function createOwnerKucoin(db,now){
 if(!Number.isSafeInteger(now))throw Error("invalid time");
 await db.prepare("INSERT OR IGNORE INTO owner_kucoin_v14(id,issued_at,expires_at,state,updated_at) VALUES(1,?,?,'waiting',?)").bind(now,now+7200000,now).run();
 return db.prepare("SELECT * FROM owner_kucoin_v14 WHERE id=1").first();
}
export function matchOwnerKucoin(row,receipt,txid){
 if(row?.state!=="waiting"||!hex64.test(txid))return null;
 const events=extractSharedEvents(receipt,txid);
 if(events.length!==1||events[0].amount!==KUCOIN_TEST_AMOUNT||events[0].sender_hex===RECIPIENT||events[0].block_time<row.issued_at||events[0].block_time>row.expires_at)return null;
 return events[0];
}
export async function confirmOwnerKucoin(db,row,receipt,txid,withdrawalRef,now){
 if(typeof withdrawalRef!=="string"||! /^[A-Za-z0-9._:-]{3,128}$/.test(withdrawalRef)||!Number.isSafeInteger(now))return false;
 const e=matchOwnerKucoin(row,receipt,txid);if(!e)return false;
 const q=await db.prepare("UPDATE owner_kucoin_v14 SET state='confirmed',txid=?,withdrawal_ref=?,observed_sender=?,updated_at=? WHERE id=1 AND state='waiting' AND issued_at=? AND expires_at=?").bind(txid,withdrawalRef,e.sender_hex,now,row.issued_at,row.expires_at).run();
 return Number(q.meta?.changes)===1;
}
