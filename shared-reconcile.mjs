// Confirmed incoming TRC20 index scan. The index is discovery only: independently
// retrieve each solid receipt before passing its events to the settlement ledger.
import {ADDRESS,extractSharedEvents,recordSharedEvent} from "./shared-wallet.mjs";
const TOKEN="TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",hex64=/^[a-f0-9]{64}$/i;
export const PAGE_LIMIT=10,WINDOW=900000,LAG=300000,OVERLAP=900000;
export function scanURL({from,to,cursor="",address=ADDRESS}){
 if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from<0||to<from||typeof cursor!=="string"||cursor.length>4096)throw Error("invalid scan window");
 const u=new URL("https://api.trongrid.io/v1/accounts/"+encodeURIComponent(address)+"/transactions/trc20");
 for(const [k,v] of Object.entries({only_confirmed:"true",only_to:"true",contract_address:TOKEN,order_by:"block_timestamp,asc",limit:String(PAGE_LIMIT),min_timestamp:String(from),max_timestamp:String(to)}))u.searchParams.set(k,v);
 if(cursor)u.searchParams.set("fingerprint",cursor);return u.toString();
}
export function parseScanPage(body,window,address=ADDRESS){
 if(body?.success!==true||!Array.isArray(body.data)||body.data.length>PAGE_LIMIT)throw Error("invalid index response");
 const ids=new Set();
 for(const row of body.data){
  if(!hex64.test(row?.transaction_id||"")||!Number.isSafeInteger(row.block_timestamp)||row.block_timestamp<window.from||row.block_timestamp>window.to)throw Error("invalid index entry");
  if(row.type==="Transfer"&&row.to===address&&row.token_info?.address===TOKEN)ids.add(row.transaction_id.toLowerCase());
  else if(row.type!=="Approval")throw Error("unexpected index entry");
 }
 const next=body.meta?.fingerprint||"";
 if(typeof next!=="string"||next.length>4096||(next&&next===window.cursor))throw Error("invalid pagination");
 // A full page without a continuation is ambiguous: do not advance silently.
 if(body.data.length===PAGE_LIMIT&&!next)throw Error("missing pagination");
 return {ids:[...ids],next};
}
export async function initScan(db){
 await db.prepare("CREATE TABLE IF NOT EXISTS shared_scan_v16(id INTEGER PRIMARY KEY CHECK(id=1),watermark INTEGER NOT NULL,window_from INTEGER,window_to INTEGER,cursor TEXT NOT NULL DEFAULT '',lease_until INTEGER NOT NULL DEFAULT 0,lease_id TEXT NOT NULL DEFAULT '',retry_after INTEGER NOT NULL DEFAULT 0,failures INTEGER NOT NULL DEFAULT 0,last_success INTEGER)").run();
}
// One bounded page per invocation; cursor retained on failure, no fund movement.
// A recent overlap mitigates index delay, but does not establish completeness of
// the provider index. Long-delay reconciliation and throughput need live validation.
export async function scanOne(db,{start,fetchPage,fetchReceipt,now=Date.now(),leaseId,receiver=null}){
 if(!Number.isSafeInteger(start)||start<0||!Number.isSafeInteger(now)||!hex64.test(leaseId||""))throw Error("invalid scan config");
 await initScan(db);
 await db.prepare("INSERT OR IGNORE INTO shared_scan_v16(id,watermark) VALUES(1,?)").bind(start).run();
 const claim=await db.prepare("UPDATE shared_scan_v16 SET lease_id=?,lease_until=? WHERE id=1 AND lease_until<=? AND retry_after<=?").bind(leaseId,now+180000,now,now).run();
 if(Number(claim.meta?.changes)!==1)return "busy";
 try{
  const state=await db.prepare("SELECT * FROM shared_scan_v16 WHERE id=1 AND lease_id=?").bind(leaseId).first();
  if(!state)throw Error("lease");
  let from=state.window_from,to=state.window_to,cursor=state.cursor;
  if(from===null||to===null){
   if(state.watermark>=now-LAG){await db.prepare("UPDATE shared_scan_v16 SET lease_until=0 WHERE id=1 AND lease_id=?").bind(leaseId).run();return "caught-up";}
   from=Math.max(start,state.watermark-OVERLAP);to=Math.min(state.watermark+WINDOW,now-LAG);cursor="";
   await db.prepare("UPDATE shared_scan_v16 SET window_from=?,window_to=?,cursor='' WHERE id=1 AND lease_id=?").bind(from,to,leaseId).run();
  }
  const page=parseScanPage(await fetchPage(scanURL({from,to,cursor,address:receiver?.address})),{from,to,cursor},receiver?.address);
  for(const txid of page.ids){
   const receipt=await fetchReceipt(txid),events=extractSharedEvents(receipt,txid,receiver?.hex);
   if(!events.length||events.length>100)throw Error("receipt not ready or oversized");
   for(const e of events)await recordSharedEvent(db,e,now);
  }
  if(page.next)await db.prepare("UPDATE shared_scan_v16 SET cursor=?,lease_until=0,failures=0,retry_after=0,last_success=? WHERE id=1 AND lease_id=?").bind(page.next,now,leaseId).run();
  else await db.prepare("UPDATE shared_scan_v16 SET watermark=?,window_from=NULL,window_to=NULL,cursor='',lease_until=0,failures=0,retry_after=0,last_success=? WHERE id=1 AND lease_id=?").bind(to,now,leaseId).run();
  return page.next?"page":"window";
 }catch{
  await db.prepare("UPDATE shared_scan_v16 SET lease_until=0,failures=MIN(failures+1,10),retry_after=?+MIN(3600000,60000*(1 << MIN(failures,6))) WHERE id=1 AND lease_id=?").bind(now,leaseId).run();
  return "retry";
 }
}
