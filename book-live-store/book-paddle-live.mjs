import {bookDraftSchema,validateBookDraft,putLiveDraft,getLiveDraft} from './book-personalization.mjs';
import {renderBookStore,BOOK_STOREFRONT_JS} from './book-storefront.mjs';
import {humanityBrowserPDF} from './book-renderer.mjs';
const ORIGIN='https://onehumanitybook.com', API='https://api.paddle.com', PRODUCT='pro_01madfah9msrvczmmz7g728mxd', PRICE='pri_01madfbc15n23egppr8ppjdvpr', PROJECT='book-of-humanity-usd-live-v1';
const STORE='/book-store', CHECKOUT='/book-checkout/payment', CREATE='/book-checkout/create', HOOK='/book-paddle-live/events', PILOT='/book-paddle-live/pilot', JS='/book-storefront.js', PAYJS='/book-checkout/payment.js';
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const pid=(p,s)=>typeof s==='string'&&new RegExp('^'+p+'_[a-z0-9]{26}$').test(s);
const bytes=s=>new TextEncoder().encode(s);
const htmlEsc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const H={'Cache-Control':'private,no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','X-Frame-Options':'DENY'};
const reply=(s,status=200)=>new Response(s,{status,headers:H});
export const schema=[bookDraftSchema,
"CREATE TABLE IF NOT EXISTS book_live_orders(id TEXT PRIMARY KEY, transaction_id TEXT UNIQUE, state TEXT NOT NULL CHECK(state IN ('creating','ready','paid')), created_at INTEGER NOT NULL, CHECK((state='creating' AND transaction_id IS NULL) OR (state IN ('ready','paid') AND transaction_id IS NOT NULL)))",
"CREATE TABLE IF NOT EXISTS book_live_events(event_id TEXT PRIMARY KEY, order_id TEXT UNIQUE NOT NULL, transaction_id TEXT UNIQUE NOT NULL, customer_id TEXT NOT NULL)",
"CREATE TABLE IF NOT EXISTS book_live_delivery(order_id TEXT PRIMARY KEY,state TEXT NOT NULL CHECK(state IN ('rendering','render-failed','sending','accepted','review','unknown')),claim TEXT NOT NULL,updated_at INTEGER NOT NULL,provider_id TEXT, http_code INTEGER)",
"CREATE TABLE IF NOT EXISTS book_live_rate(key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at INTEGER NOT NULL)"];
const init=db=>db.batch(schema.map(s=>db.prepare(s)));
const configured=e=>e.BOOK_PADDLE_LIVE_DB&&e.BROWSER&&/^pdl_live_apikey_[a-zA-Z0-9_]+$/.test(e.BOOK_PADDLE_LIVE_API_KEY??'')&&/^live_[a-zA-Z0-9_]+$/.test(e.BOOK_PADDLE_LIVE_CLIENT_TOKEN??'')&&String(e.BOOK_PADDLE_LIVE_WEBHOOK_SECRET??'').length>=16&&String(e.BOOK_PADDLE_LIVE_PILOT_PASS??'').length>=32&&typeof e.BOOK_PADDLE_LIVE_RESEND_KEY==='string'&&e.BOOK_PADDLE_LIVE_RESEND_KEY.startsWith('re_');
const opened=e=>configured(e)&&e.BOOK_PADDLE_LIVE_ENABLED==='enabled-v1';
function shell(markup,javascript=false,status=200){
 return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Book of Humanity</title><style>body{max-width:680px;margin:6vh auto;padding:20px;background:#f8f5ed;color:#17211d;font:18px/1.5 system-ui}input,button{padding:10px;font:inherit;margin:8px}p{max-width:65ch}</style><main>'+markup+'</main></html>',{status,headers:{...H,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; style-src 'unsafe-inline';"+(javascript?" script-src 'self' https://cdn.paddle.com; connect-src 'self' https://*.paddle.com; frame-src https://*.paddle.com;":"")}});
}
function storefront(e,lang,pilot=null){
 let result=renderBookStore({lang,mode:pilot?'live':opened(e)?'live':'preview',purchaseOpen:!!pilot||opened(e)});
 if(pilot){ result=result.replace('<input type="hidden" name="action" value="create">','<input type="hidden" name="action" value="create"><input type="hidden" name="access" value="'+htmlEsc(pilot)+'">').replace('<main>','<main><p class="status">Private LIVE checkout diagnostic. Do not pay. Fictional details only.</p>'); }
 return new Response(result,{headers:{...H,'Content-Type':'text/html; charset=utf-8','X-Robots-Tag':pilot?'noindex, nofollow':'index, follow','Content-Security-Policy':"default-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; style-src 'unsafe-inline'; script-src 'self';"}});
}
async function limited(req,max){
 if(!req.body)return null;
 const n=req.headers.get('content-length');if(n&&(!/^\d+$/.test(n)||Number(n)>max))return null;
 const rd=req.body.getReader();let len=0,parts=[];
 try{while(true){const {done,value}=await rd.read();if(done)break;len+=value.byteLength;if(len>max){await rd.cancel();return null}parts.push(value)}const raw=new Uint8Array(len);let pos=0;for(const p of parts){raw.set(p,pos);pos+=p.length}return raw}catch{return null}finally{rd.releaseLock()}
}
async function postFields(req){
 if(req.headers.get('origin')!==ORIGIN||!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers.get('content-type')??''))return null;
 const raw=await limited(req,8192);if(!raw)return null;
 try{return new URLSearchParams(new TextDecoder('utf-8',{fatal:true}).decode(raw))}catch{return null}
}
async function matches(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length>160)return false; const k=await crypto.subtle.digest('SHA-256',bytes(a)),l=await crypto.subtle.digest('SHA-256',bytes(b));let x=0;for(let i=0;i<32;i++)x|=new Uint8Array(k)[i]^new Uint8Array(l)[i];return x===0}
export function paymentMatches(event,order){
 const t=event?.data,line=t?.items?.[0],p=line?.price;
 return Boolean(order&&UUID.test(order.id)&&pid('evt',event?.event_id)&&event?.event_type==='transaction.completed'&&t?.status==='completed'&&t.collection_mode==='automatic'&&pid('txn',t.id)&&t.id===order.transaction_id&&pid('ctm',t.customer_id)&&t.custom_data?.project===PROJECT&&t.custom_data?.order_id===order.id&&t.currency_code==='USD'&&Array.isArray(t.items)&&t.items.length===1&&line?.quantity===1&&p?.id===PRICE&&p?.product_id===PRODUCT&&p.billing_cycle===null&&p.unit_price?.currency_code==='USD'&&p.unit_price?.amount==='100'&&t.discount_id===null&&t.details?.totals?.discount==='0'&&t.details?.totals?.credit==='0'&&Number(t.details?.totals?.total)>=100);
}
export async function verifyWebhook(raw,signature,secret,now=Date.now()){
 if(!(raw instanceof Uint8Array)||typeof signature!=='string'||signature.length>1024||typeof secret!=='string'||secret.length<16)return false;
 const parts=signature.split(';').map(x=>x.trim()),ts=parts.filter(x=>/^ts=\d{1,12}$/.test(x)),hs=parts.filter(x=>/^h1=[a-f0-9]{64}$/i.test(x));if(ts.length!==1||!hs.length||hs.length>4)return false;
 const t=Number(ts[0].slice(3))*1000;if(t<now-300000||t>now+60000)return false;
 const prefix=bytes(ts[0].slice(3)+':'),data=new Uint8Array(prefix.length+raw.length);data.set(prefix);data.set(raw,prefix.length);
 try{const key=await crypto.subtle.importKey('raw',bytes(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);for(const h of hs){if(await crypto.subtle.verify('HMAC',key,Uint8Array.from(h.slice(3).match(/../g),x=>parseInt(x,16)),data))return true}}catch{}return false
}
export function checkoutPayload(id){
 if(!UUID.test(id))throw Error('invalid order');
 return {items:[{price_id:PRICE,quantity:1}],collection_mode:'automatic',currency_code:'USD',custom_data:{project:PROJECT,order_id:id},checkout:{url:ORIGIN+CHECKOUT}};
}
async function provider(e,path,opts={},fetcher=fetch){
 return fetcher(API+path,{...opts,redirect:'error',signal:AbortSignal.timeout(12000),headers:{authorization:'Bearer '+e.BOOK_PADDLE_LIVE_API_KEY,'content-type':'application/json','paddle-version':'1'}});
}
async function createTransaction(e,id,fetcher=fetch){
 const resp=await provider(e,'/transactions',{method:'POST',body:JSON.stringify(checkoutPayload(id))},fetcher);
 if(!resp.ok)throw Error('provider failed');
 const t=(await resp.json()).data;
 if(!pid('txn',t?.id)||t.custom_data?.project!==PROJECT||t.custom_data?.order_id!==id||t.currency_code!=='USD'||!['draft','ready'].includes(t.status))throw Error('transaction unresolved');
 return t.id;
}
async function hashRate(e,ip,bucket){
 const k=await crypto.subtle.importKey('raw',bytes(e.BOOK_PADDLE_LIVE_PILOT_PASS),{name:'HMAC',hash:'SHA-256'},false,['sign']);return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',k,bytes(ip+':'+bucket))),x=>x.toString(16).padStart(2,'0')).join('');
}
async function rate(db,e,req){
 const ip=req.headers.get('CF-Connecting-IP');if(!ip||ip.length>100)return false;
 const bucket=Math.floor(Date.now()/600000),key=await hashRate(e,ip,bucket);
 const r=await db.prepare("INSERT INTO book_live_rate(key,count,expires_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<6").bind(key,(bucket+2)*600000).run();return !!r.meta.changes
}
export async function recordEvent(db,event){
 const t=event?.data;
 if(!pid('txn',t?.id))return 'unmatched';
 const order=await db.prepare('SELECT id,transaction_id,state FROM book_live_orders WHERE transaction_id=?').bind(t.id).first();
 if(!paymentMatches(event,order))return 'unmatched';
 if(order.state==='paid')return 'already-paid';
 if(order.state!=='ready')return 'unmatched';
 const r=await db.batch([
  db.prepare("INSERT OR IGNORE INTO book_live_events(event_id,order_id,transaction_id,customer_id) SELECT ?,id,transaction_id,? FROM book_live_orders WHERE id=? AND state='ready'").bind(event.event_id,t.customer_id,order.id),
  db.prepare("UPDATE book_live_orders SET state='paid' WHERE id=? AND state='ready' AND EXISTS(SELECT 1 FROM book_live_events WHERE event_id=? AND order_id=?)").bind(order.id,event.event_id,order.id)]);
 return r[1].meta.changes?'queued':'already-paid';
}
export async function getCustomerEmail(e,customerId,fetcher=fetch){
 if(!pid('ctm',customerId))throw Error('customer ID');
 const r=await provider(e,'/customers/'+customerId,{method:'GET'},fetcher);if(!r.ok)throw Error('customer lookup');
 const d=(await r.json()).data,to=String(d?.email??'').trim();
 if(d?.id!==customerId||to.length>254||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(to))throw Error('customer mismatch');
 return to;
}
export async function deliver(e,id,{now=()=>Date.now(),fetcher=fetch,render=humanityBrowserPDF}={}){
 const db=e.BOOK_PADDLE_LIVE_DB, token=crypto.randomUUID(),time=now();
 const claim=await db.prepare("INSERT INTO book_live_delivery(order_id,state,claim,updated_at) SELECT id,'rendering',?,? FROM book_live_orders WHERE id=? AND state='paid' ON CONFLICT(order_id) DO UPDATE SET state='rendering',claim=excluded.claim,updated_at=excluded.updated_at WHERE book_live_delivery.state='render-failed' OR (book_live_delivery.state='rendering' AND book_live_delivery.updated_at<=?)").bind(token,time,id,time-120000).run();
 if(!claim.meta.changes)return 'already-claimed-or-not-paid';
 let pdf,to,draft;
 try{const ev=await db.prepare('SELECT customer_id FROM book_live_events WHERE order_id=?').bind(id).first();draft=await getLiveDraft(db,id);if(!draft||!ev)throw Error('missing draft');to=await getCustomerEmail(e,ev.customer_id,fetcher);pdf=await render(e,'bundle',draft.lang,{id,...draft},true);if(typeof pdf?.content!=='string'||!pdf.content.startsWith('JVBERi0'))throw Error('PDF invalid')}
 catch{await db.prepare("UPDATE book_live_delivery SET state='render-failed',updated_at=? WHERE order_id=? AND claim=? AND state='rendering'").bind(now(),id,token).run();return 'render-failed'}
 const s=await db.prepare("UPDATE book_live_delivery SET state='sending',updated_at=? WHERE order_id=? AND claim=? AND state='rendering'").bind(now(),id,token).run();if(!s.meta.changes)return 'render-lease-lost';
 let state='unknown',providerId=null,code=null;
 try{const ar=draft.lang==='ar',r=await fetcher('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{authorization:'Bearer '+e.BOOK_PADDLE_LIVE_RESEND_KEY,'content-type':'application/json','idempotency-key':'book-live-'+id},body:JSON.stringify({from:'The Book of Humanity <support@onehumanitybook.com>',to:[to],subject:ar?'كتاب البشرية — صفحتك وشهادتك':'The Book of Humanity — your personal page and certificate',text:(ar?'شكراً لمشاركتك. تجد صفحتك الرقمية وشهادتك وغلافك في المرفق. مرجع الطلب: ':'Thank you for participating. Your personalized digital page, certificate and cover are attached. Order reference: ')+id,attachments:[{filename:'Book-of-Humanity-'+id+'.pdf',content:pdf.content}]})});code=r.status;let x=await r.json();if(r.ok&&/^[a-zA-Z0-9-]{1,100}$/.test(x?.id??'')){state='accepted';providerId=x.id}else if(code>=400&&code<500&&code!==408&&code!==429)state='review'}catch{}
 await db.prepare("UPDATE book_live_delivery SET state=?,provider_id=?,http_code=?,updated_at=? WHERE order_id=? AND claim=? AND state='sending'").bind(state,providerId,code,now(),id,token).run();return state
}
const pilotForm=()=>shell('<h1>Private Live checkout diagnostic</h1><p>No payment submission is authorized for diagnostics. Public opening is controlled separately.</p><form method="post"><label>Private access <input name="access" type="password" autocomplete="off" required maxlength="160"></label><button name="action" value="studio">Open private checkout diagnostic</button><button name="action" value="probe">Read-only Paddle API probe</button></form>');
export default {
 async fetch(req,e,ctx){
  const url=new URL(req.url),path=url.pathname;if(url.origin!==ORIGIN)return reply('Not found',404);
  const lang=url.searchParams.get('lang')==='ar'?'ar':'en';
  if(path===STORE&&req.method==='GET')return storefront(e,lang);
  if(path===JS&&req.method==='GET')return new Response(BOOK_STOREFRONT_JS,{headers:{...H,'Content-Type':'application/javascript; charset=utf-8'}});
  if(!configured(e))return reply('Not available',503);
  const db=e.BOOK_PADDLE_LIVE_DB;
  try{
   if(path===PILOT&&req.method==='GET')return pilotForm();
   if(path===PILOT&&req.method==='POST'){
    const f=await postFields(req),pass=f?.get('access');if(!await matches(pass,e.BOOK_PADDLE_LIVE_PILOT_PASS))return reply('Forbidden',403);
    if(f.get('action')==='studio')return storefront(e,lang,pass);
    if(f.get('action')==='probe'){const r=await provider(e,'/transactions?per_page=1',{method:'GET'});return reply('Live API HTTP '+r.status)}
    return reply('Unknown action',400);
   }
   if(path===CREATE&&req.method==='POST'){
    const f=await postFields(req);if(!f||(!opened(e)&&!await matches(f?.get('access'),e.BOOK_PADDLE_LIVE_PILOT_PASS)))return reply('Orders closed',403);
    const draft=validateBookDraft(f);if(!draft)return reply('Invalid draft',400);
    await init(db);if(!await rate(db,e,req))return reply('Please try again shortly',429);
    const id=crypto.randomUUID(),r=await db.prepare("INSERT INTO book_live_orders(id,state,created_at) VALUES(?,'creating',?)").bind(id,Date.now()).run();
    if(!r.meta.changes||!await putLiveDraft(db,id,draft))return reply('Cannot prepare order',409);
    let tx;try{tx=await createTransaction(e,id)}catch{return reply('Checkout could not be prepared. Contact support and quote '+id+'. Do not retry blindly.',502)}
    const bind=await db.prepare("UPDATE book_live_orders SET state='ready',transaction_id=? WHERE id=? AND state='creating'").bind(tx,id).run();
    if(!bind.meta.changes)return reply('Checkout pending reconciliation: '+id,409);
    return new Response(null,{status:303,headers:{...H,Location:ORIGIN+CHECKOUT+'?_ptxn='+tx}});
   }
   if(path===CHECKOUT&&req.method==='GET'){
    const tx=url.searchParams.get('_ptxn');if(!pid('txn',tx))return reply('Not found',404);
    const order=await db.prepare("SELECT id FROM book_live_orders WHERE transaction_id=? AND state='ready'").bind(tx).first();if(!order)return reply('Not found',404);
    return shell('<h1>Book of Humanity · secure payment</h1><p>One personalized digital page and certificate. US$1 base price; any tax is shown by Paddle. Do not pay if testing.</p><p>Order: '+htmlEsc(order.id)+'</p><button data-transaction="'+htmlEsc(tx)+'">Open secure checkout</button><script defer src="https://cdn.paddle.com/paddle/v2/paddle.js"></script><script defer src="'+PAYJS+'"></script>',true)
   }
   if(path===PAYJS&&req.method==='GET')return new Response('Paddle.Initialize({token:'+JSON.stringify(e.BOOK_PADDLE_LIVE_CLIENT_TOKEN)+'});document.querySelector("button").addEventListener("click",()=>Paddle.Checkout.open({transactionId:document.querySelector("button").dataset.transaction,settings:{showAddDiscounts:false}}));',{headers:{...H,'Content-Type':'application/javascript; charset=utf-8'}});
   if(path===HOOK&&req.method==='POST'){
    const raw=await limited(req,256*1024);if(!raw||!await verifyWebhook(raw,req.headers.get('Paddle-Signature'),e.BOOK_PADDLE_LIVE_WEBHOOK_SECRET))return reply('Unauthorized',401);
    let event;try{event=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw))}catch{return reply('Invalid JSON',400)}
    if(event.event_type!=='transaction.completed')return reply('Ignored');
    await init(db);const result=await recordEvent(db,event);
    if(result==='queued'||result==='already-paid')ctx.waitUntil(deliver(e,event.data.custom_data.order_id).catch(()=>{}));
    return reply(result)
   }
   return reply('Not found',404)
  }catch{return reply('Service temporarily unavailable',503)}
 },
 async scheduled(_controller,e,ctx){
  if(!configured(e))return;
  ctx.waitUntil((async()=>{const db=e.BOOK_PADDLE_LIVE_DB;await init(db);const r=await db.prepare("SELECT o.id FROM book_live_orders o LEFT JOIN book_live_delivery d ON d.order_id=o.id WHERE o.state='paid' AND (d.order_id IS NULL OR d.state='render-failed' OR (d.state='rendering' AND d.updated_at<=?)) ORDER BY o.created_at LIMIT 5").bind(Date.now()-120000).all();for(const row of r.results??[])await deliver(e,row.id);await db.prepare("DELETE FROM book_live_rate WHERE expires_at<?").bind(Date.now()).run()})().catch(()=>{}))
 }
};
