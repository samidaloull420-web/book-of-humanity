import {decodeBase58,getBytes,sha256,toBeHex} from "ethers";
import {ADDRESS} from "./shared-wallet.mjs";

// Public commercial wallet only. Missing or old campaign address never falls back.
export function readBookReceiver(env){
 const address=env.HUMANITY_BOOK_TRON_ADDRESS;
 if(typeof address!=="string"||!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)||address===ADDRESS)return null;
 try{
  const bytes=getBytes(toBeHex(decodeBase58(address),25));
  const checksum=Array.from(bytes.slice(21),b=>b.toString(16).padStart(2,"0")).join("");
  if(bytes[0]!==0x41||checksum!==sha256(sha256(bytes.slice(0,21))).slice(2,10))return null;
  return {address,hex:Array.from(bytes.slice(1,21),b=>b.toString(16).padStart(2,"0")).join("")};
 }catch{return null;}
}

// Bind the shared ledger and scan cursor to one immutable receiver. Never
// reinterpret an old invoice, event, or cursor under a different address.
export async function bindBookReceiver(db,env){
 const receiver=readBookReceiver(env);
 if(!receiver)throw Error("book-receiver-unconfigured");
 await db.prepare("CREATE TABLE IF NOT EXISTS book_shared_receiver_v1(id INTEGER PRIMARY KEY CHECK(id=1),address TEXT NOT NULL UNIQUE)").run();
 let row=await db.prepare("SELECT address FROM book_shared_receiver_v1 WHERE id=1").first();
 if(!row){
  for(const t of ["shared_invoices_v16","shared_events_v16","shared_scan_v16"]){
   if(await db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name=?").bind(t).first()&&await db.prepare("SELECT 1 AS present FROM "+t+" LIMIT 1").first())throw Error("legacy-shared-ledger-requires-review");
  }
  await db.prepare("INSERT OR IGNORE INTO book_shared_receiver_v1(id,address) VALUES(1,?)").bind(receiver.address).run();
  row=await db.prepare("SELECT address FROM book_shared_receiver_v1 WHERE id=1").first();
 }
 if(row?.address!==receiver.address)throw Error("book-receiver-epoch-mismatch");
 return receiver;
}
