// Read-only payment matching core for dedicated invoice addresses.
// Not connected to live checkout. Call only with a confirmed receipt from a trusted TRON node.
// Persist event IDs globally uniquely, enforce unique deposit addresses and settle atomically before fulfillment.
// No signing keys, address generation or sweep functionality here.
const USDT="a614f803b6fd780986a42c78ec9c7f77e6ded13c",TRANSFER="ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
// Only the adopted campaign prices (whole USDT, day 1 through 30) are valid.
const validPrice=n=>Number.isSafeInteger(n)&&n>=1000000&&n<=30000000&&n%1000000===0;
export function matchDedicatedReceipt(info, invoice, requestedTxid){
 const isHex=(x,n)=>typeof x==="string"&&x.length===n&&/^[0-9a-f]+$/i.test(x);
 if(!invoice||!isHex(invoice.destination_hex,40)||!validPrice(invoice.amount_microusd)||!Number.isSafeInteger(invoice.issued_at)||!Number.isSafeInteger(invoice.expires_at)||invoice.expires_at<=invoice.issued_at||!isHex(requestedTxid,64))return {status:"invalid-invoice",events:[]};
 const txid=requestedTxid.toLowerCase(),destination=invoice.destination_hex.toLowerCase();
 if(!info||!isHex(info.id,64)||info.id.toLowerCase()!==txid||!Number.isSafeInteger(info.blockNumber)||info.blockNumber<=0||!Number.isSafeInteger(info.blockTimeStamp))return {status:"not-confirmed",events:[]};
 if(info.result==="FAILED"||info.receipt?.result!=="SUCCESS")return {status:"execution-failed",events:[]};
 if(!Array.isArray(info.log))return {status:"no-transfer",events:[]};
 const events=[];
 for(let index=0;index<info.log.length;index++){
  const log=info.log[index];
  if(typeof log?.address!=="string"||log.address.toLowerCase()!==USDT||!Array.isArray(log.topics)||typeof log.topics[0]!=="string"||log.topics[0].toLowerCase()!==TRANSFER)continue;
  if(log.topics.length!==3||!isHex(log.topics[1],64)||!isHex(log.topics[2],64)||!isHex(log.data,64)||!/^0{24}/.test(log.topics[1])||!/^0{24}/.test(log.topics[2]))return {status:"malformed-transfer",events:[]};
  if(log.topics[2].slice(24).toLowerCase()!==destination)continue;
  const amount=BigInt("0x"+log.data);
  if(amount===0n)continue;
  if(amount>BigInt(Number.MAX_SAFE_INTEGER))return {status:"manual-review",events:[]};
  events.push({event_id:txid+":"+index,txid,log_index:index,amount_microusd:Number(amount),block_time:info.blockTimeStamp,destination_hex:destination});
 }
 if(!events.length)return {status:"no-transfer",events:[]};
 const total=events.reduce((a,e)=>a+BigInt(e.amount_microusd),0n);
 if(total>BigInt(Number.MAX_SAFE_INTEGER))return {status:"manual-review",events:[]};
 const status=info.blockTimeStamp<invoice.issued_at?"early-review":info.blockTimeStamp>invoice.expires_at?"late-review":total===BigInt(invoice.amount_microusd)?"exact":total<BigInt(invoice.amount_microusd)?"partial":"excess-review";
 return {status,events,total_microusd:Number(total)};
}

export function summarizeDedicatedEvents(invoice,events){
 if(!invoice||!validPrice(invoice.amount_microusd)||!Array.isArray(events)||typeof invoice.destination_hex!=="string"||! /^[0-9a-f]{40}$/i.test(invoice.destination_hex)||!Number.isSafeInteger(invoice.issued_at)||!Number.isSafeInteger(invoice.expires_at)||invoice.expires_at<=invoice.issued_at)return {status:"invalid-invoice"};
 const seen=new Map();let total=0n,review=false;
 for(const e of events){
  if(!e||typeof e.txid!=="string"||!/^[0-9a-f]{64}$/.test(e.txid)||!Number.isSafeInteger(e.log_index)||e.log_index<0||e.event_id!==e.txid+":"+e.log_index||e.destination_hex!==invoice.destination_hex.toLowerCase()||!Number.isSafeInteger(e.amount_microusd)||e.amount_microusd<=0||!Number.isSafeInteger(e.block_time))return {status:"manual-review"};
  if(seen.has(e.event_id)){const old=seen.get(e.event_id);if(old.amount_microusd!==e.amount_microusd||old.block_time!==e.block_time)return {status:"manual-review"};continue}
  seen.set(e.event_id,e);
  if(e.block_time<invoice.issued_at||e.block_time>invoice.expires_at)review=true;
  total+=BigInt(e.amount_microusd);
 }
 if(total>BigInt(Number.MAX_SAFE_INTEGER))return {status:"manual-review"};
 return {status:review||total>BigInt(invoice.amount_microusd)?"manual-review":total===BigInt(invoice.amount_microusd)?"exact":total>0n?"partial":"unpaid",total_microusd:Number(total),event_count:seen.size};
}
