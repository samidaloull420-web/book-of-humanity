import {validateBookDraft,putSandboxDraft,getSandboxDraft} from './book-personalization.mjs';
import {renderBookStore,BOOK_STOREFRONT_JS} from './book-storefront.mjs';
import {createBookSandboxCheckout,validBookSandboxOrigin} from './book-paddle-sandbox.mjs';
import {addSandboxOrder,bindSandboxTransaction,claimSandboxCreation,initBookSandboxLedger,recordVerifiedBookSandboxEvent} from './book-paddle-ledger.mjs';

const PRODUCT='pro_01madfyb7djw0bagqwxy184x69';
const PRICE='pri_01madfym6nsf0v39kdh39wvrjz';
const CHECKOUT='/book-sandbox-payment', PILOT='/book-sandbox-pilot', HOOK='/book-sandbox-paddle-events', STUDIO='/book-sandbox-storefront.js';
const ascii=s=>new TextEncoder().encode(s);
const fmt=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const tnv=/^txn_[a-z0-9]{26}$/;
const safeHeader={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'};
const reply=(body,status=200)=>new Response(body,{status,headers:safeHeader});
const idCheck=/^[a-zA-Z0-9-]{1,100}$/;
const h=s=>s.replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'})[c]);
const shell=(markup,javascript=false,status=200)=>new Response(
 '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Book of Humanity · test mode</title>'
 +'<style>body{max-width:680px;margin:6vh auto;padding:20px;background:#f8f5ed;color:#17211d;font:18px/1.5 system-ui}input,button{padding:10px;font:inherit;margin:8px}p{max-width:65ch}</style><main>'+markup+'</main></html>',
 {status,headers:{...safeHeader,'Referrer-Policy':'same-origin','Content-Type':'text/html; charset=utf-8',
 'Content-Security-Policy':"default-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; style-src 'unsafe-inline';"+
 (javascript?" script-src 'self' https://cdn.paddle.com; connect-src 'self' https://*.paddle.com; frame-src https://*.paddle.com;":"")}}
);
const enabled=e=>e.BOOK_PADDLE_TEST_MODE==='sandbox-only-v1'&&!!e.BOOK_PADDLE_TEST_DB&&!!validBookSandboxOrigin(e.BOOK_PADDLE_TEST_ORIGIN)&&
 /^[a-zA-Z0-9_-]{24,160}$/.test(e.BOOK_PADDLE_PILOT_PASS??'')&&
 typeof e.BOOK_PADDLE_SANDBOX_API_KEY==='string'&&e.BOOK_PADDLE_SANDBOX_API_KEY.startsWith('pdl_sdbx_apikey_')&&
 /^test_[a-zA-Z0-9_]+$/.test(e.BOOK_PADDLE_SANDBOX_CLIENT_TOKEN??'')&&
 typeof e.BOOK_PADDLE_SANDBOX_WEBHOOK_SECRET==='string'&&e.BOOK_PADDLE_SANDBOX_WEBHOOK_SECRET.length>=16;
async function limitedBody(req,max){
 if(!req.body) return null;
 const declared=req.headers.get('content-length');
 if(declared&&(!/^\d+$/.test(declared)||Number(declared)>max))return null;
 const rd=req.body.getReader();let length=0, chunks=[];
 try{
  while(true){
   const {done,value}=await rd.read();
   if(done)break;
   length+=value.byteLength;
   if(length>max){await rd.cancel();return null}
   chunks.push(value);
  }
  const bytes=new Uint8Array(length);let pos=0;
  for(const c of chunks){bytes.set(c,pos);pos+=c.length}
  return bytes;
 }catch{return null}finally{rd.releaseLock()}
}

// Verify the exact signed bytes using standard Web Crypto HMAC per Paddle's
// published webhook procedure. JSON parsing and order lookup come afterwards.
export async function bookPaddleWebhookVerified(raw,signature,secret,now=Date.now()){
 if(!(raw instanceof Uint8Array)||typeof signature!=='string'||signature.length>1024||
    typeof secret!=='string'||secret.length<16)return false;
 const parts=signature.split(';').map(x=>x.trim());
 const timestamps=parts.filter(s=>/^ts=\d{1,12}$/.test(s));
 const signatures=parts.filter(s=>/^h1=[a-f0-9]{64}$/i.test(s));
 if(timestamps.length!==1||signatures.length===0||signatures.length>4)return false;
 const ts=timestamps[0].slice(3),at=Number(ts)*1000;
 if(!Number.isFinite(now)||at<now-300000||at>now+60000)return false;
 const prefix=ascii(ts+':'), data=new Uint8Array(prefix.length+raw.length);
 data.set(prefix);data.set(raw,prefix.length);
 try{
  const key=await crypto.subtle.importKey('raw',ascii(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  for(const hex of signatures){
   const digest=Uint8Array.from(hex.slice(3).match(/../g),b=>parseInt(b,16));
   if(await crypto.subtle.verify('HMAC',key,digest,data))return true;
  }
 }catch{}
 return false;
}

const pilot=()=>shell('<h1>Book of Humanity sandbox pilot</h1><p>No real payments. Synthetic documents can go only to the configured Book test inbox.</p>'
 +'<form method="post"><label>Private test access <input name="access" type="password" required maxlength="160" autocomplete="off"></label>'
 +'<button name="action" value="studio">Open private personalized US$1 sandbox studio</button><button name="action" value="probe">Read-only Sandbox API diagnostic</button></form>'
 +'<form method="post"><label>Private test access <input name="access" type="password" required maxlength="160" autocomplete="off"></label>'
 +'<label>Test reference <input name="order" required maxlength="36"></label><button name="action" value="status">Read settlement and delivery status</button><button name="action" value="retry-delivery">Recover a pre-send interruption</button></form>');

// Retry only rendering that never crossed the sending boundary. A timed-out
// provider call must be reconciled in Resend, not retried with a fresh PDF.
const RENDER_LEASE_MS=120000;
export async function sendTestBundle(env,orderId,mail,now=()=>Date.now(),fetcher=fetch){
 const db=env.BOOK_PADDLE_TEST_DB;
 if(!env.MAIL_TEST_TO||!env.RESEND_API_KEY||!env.BROWSER||!mail?.render||!mail?.from)return 'email-not-configured';
 const to=env.MAIL_TEST_TO.trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)||to.length>250)return 'email-not-configured';
 await db.prepare("CREATE TABLE IF NOT EXISTS book_paddle_sandbox_mail_v2(order_id TEXT PRIMARY KEY, state TEXT NOT NULL, claim TEXT NOT NULL, updated_at INTEGER NOT NULL, provider_id TEXT, http_code INTEGER)").run();
 const token=crypto.randomUUID(), time=now();
 const claim=await db.prepare("INSERT INTO book_paddle_sandbox_mail_v2(order_id,state,claim,updated_at) SELECT order_id,'rendering',?,? FROM book_paddle_sandbox_outbox WHERE order_id=? ON CONFLICT(order_id) DO UPDATE SET state='rendering',claim=excluded.claim,updated_at=excluded.updated_at WHERE book_paddle_sandbox_mail_v2.state='render-failed' OR (book_paddle_sandbox_mail_v2.state='rendering' AND book_paddle_sandbox_mail_v2.updated_at<=?)").bind(token,time,orderId,time-RENDER_LEASE_MS).run();
 if(!claim.meta.changes)return 'already-claimed-or-not-paid';
 let pdf;
 try{
  const draft=await getSandboxDraft(db,orderId);
  if(!draft)throw Error('missing immutable order draft');
  pdf=await mail.render(env,'bundle',draft.lang,{name:draft.name,country:draft.country,message:draft.message,order_ref:orderId},false);
  if(typeof pdf?.content!=='string'||!pdf.content.startsWith('JVBERi0'))throw Error('invalid PDF');
 }catch{
  await db.prepare("UPDATE book_paddle_sandbox_mail_v2 SET state='render-failed',updated_at=? WHERE order_id=? AND claim=? AND state='rendering'").bind(now(),orderId,token).run();
  return 'render-failed';
 }
 const sending=await db.prepare("UPDATE book_paddle_sandbox_mail_v2 SET state='sending',updated_at=? WHERE order_id=? AND claim=? AND state='rendering'").bind(now(),orderId,token).run();
 if(!sending.meta.changes)return 'render-lease-lost';
 let state='unknown',pid=null,code=null;
 try{
  const r=await fetcher('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
   headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'book-paddle-sandbox-'+orderId},
   body:JSON.stringify({from:mail.from,to:[to],subject:'Book of Humanity — sandbox order documents',
    text:'Test only; there was no real charge. Attached are the synthetic personalized page, certificate and cover. Test reference: '+orderId,
    attachments:[{filename:'Book-of-Humanity-TEST.pdf',content:pdf.content}]})});
  code=r.status;const x=await r.json();
  if(r.ok&&idCheck.test(x?.id??'')){pid=x.id;state='accepted'}else if(r.status>=400&&r.status<500&&r.status!==408&&r.status!==429)state='rejected';
 }catch{}
 await db.prepare("UPDATE book_paddle_sandbox_mail_v2 SET state=?,provider_id=?,http_code=?,updated_at=? WHERE order_id=? AND claim=? AND state='sending'").bind(state,pid,code,now(),orderId,token).run();
 return state;
}

export async function handleBookPaddleTest(request,env,ctx,mail){
 const url=new URL(request.url);
 if(![PILOT,HOOK,CHECKOUT,CHECKOUT+'.js',STUDIO].includes(url.pathname))return null;
 const origin=validBookSandboxOrigin(env.BOOK_PADDLE_TEST_ORIGIN);
 if(!origin||url.origin!==origin||!enabled(env))return reply('Not found',404);
 let {method}=request;
 if(url.pathname===STUDIO&&method==='GET')return new Response(BOOK_STOREFRONT_JS,{headers:{...safeHeader,'Content-Type':'application/javascript; charset=utf-8'}});
 if(url.pathname===CHECKOUT+'.js'&&method==='GET'){
  // This token is client-side and sandbox-only. No server secret leaves the worker.
  const js='Paddle.Environment.set("sandbox"); Paddle.Initialize({token:'+JSON.stringify(env.BOOK_PADDLE_SANDBOX_CLIENT_TOKEN)+'});'
   +'document.querySelector("button").addEventListener("click",()=>{Paddle.Checkout.open({transactionId:document.querySelector("button").dataset.transaction});});';
  return new Response(js,{headers:{...safeHeader,'Content-Type':'application/javascript; charset=utf-8'}});
 }
 if(url.pathname===CHECKOUT&&method==='GET'){
  const tx=url.searchParams.get('_ptxn')??'';
  if(!tnv.test(tx))return reply('No matching test order',404);
  const o=await env.BOOK_PADDLE_TEST_DB.prepare("SELECT id FROM book_paddle_sandbox_orders WHERE transaction_id=? AND state='ready'").bind(tx).first();
  if(!o)return reply('No matching test order',404);
  return shell('<h1>US$1 test payment</h1><p>Sandbox only. Use only a Paddle test card. This does not open public book sales.</p><p>Reference: '+h(o.id)+'</p>'
    +'<button type="button" data-transaction="'+h(tx)+'">Open test checkout</button>'
    +'<script defer src="https://cdn.paddle.com/paddle/v2/paddle.js"></script><script defer src="'+CHECKOUT+'.js"></script>',true);
 }
 if(url.pathname===HOOK){
  if(method!=='POST')return reply('Method not allowed',405);
  const raw=await limitedBody(request,256*1024);
  if(!raw||!await bookPaddleWebhookVerified(raw,request.headers.get('Paddle-Signature'),env.BOOK_PADDLE_SANDBOX_WEBHOOK_SECRET))return reply('Not accepted',401);
  let event;try{event=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{return reply('Invalid JSON',400)}
  if(event?.event_type!=='transaction.completed')return reply('Ignored');
  try{
   await initBookSandboxLedger(env.BOOK_PADDLE_TEST_DB);
   const status=await recordVerifiedBookSandboxEvent(env.BOOK_PADDLE_TEST_DB,event);
   if(status==='queued'&&ctx?.waitUntil){
    ctx.waitUntil(sendTestBundle(env,event.data.custom_data.order_id,mail).catch(()=>{}));
   }
   return reply(status);
  }catch{return reply('Test settlement temporarily unavailable',503)}
 }
 if(url.pathname!==PILOT)return reply('Method not allowed',405);
 if(method==='GET')return pilot();
 if(method!=='POST'||request.headers.get('Origin')!==origin||
 !/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get('Content-Type')??''))return reply('Forbidden',403);
 const raw=await limitedBody(request,8192);
 const fields=raw?new URLSearchParams(new TextDecoder().decode(raw)):null;
 const access=fields?.get('access')??'';
 if(access.length>160||!mail?.matches||!await mail.matches(access,env.BOOK_PADDLE_PILOT_PASS))return reply('Forbidden',403);
 try{
  const db=env.BOOK_PADDLE_TEST_DB;
  await initBookSandboxLedger(db);
  if(['status','retry-delivery'].includes(fields.get('action'))){
   const id=fields.get('order')??'';
   if(!fmt.test(id))return reply('Invalid reference',400);
   const row=await db.prepare('SELECT state FROM book_paddle_sandbox_orders WHERE id=?').bind(id).first();
   if(!row)return reply('Not found',404);
   if(fields.get('action')==='retry-delivery'){
    if(row.state!=='paid')return reply('Not settled',409);
    const result=await sendTestBundle(env,id,mail);
    return reply('Recovery: '+result);
   }
   const table=await db.prepare("SELECT 1 ok FROM sqlite_schema WHERE type='table' AND name='book_paddle_sandbox_mail_v2'").first();
   const delivery=table?await db.prepare('SELECT state,provider_id FROM book_paddle_sandbox_mail_v2 WHERE order_id=?').bind(id).first():null;
   return reply('Sandbox order: '+row.state+'; delivery: '+(delivery?.state??'not-sent')+(delivery?.provider_id?'; delivery reference: '+delivery.provider_id:''));
  }
  if(fields.get('action')==='probe'){
   // Authentication and same-origin form checks above; read only. No API body or PII leaves worker.
   try{
    const r=await fetch('https://sandbox-api.paddle.com/transactions?per_page=1',{
     method:'GET',redirect:'error',signal:AbortSignal.timeout(12000),
     headers:{Authorization:'Bearer '+env.BOOK_PADDLE_SANDBOX_API_KEY,'Paddle-Version':'1'}
    });
    let code='none';if(!r.ok){try{const c=(await r.json())?.error?.code;if(typeof c==='string'&&/^[a-z0-9_]{1,80}$/.test(c))code=c;}catch{}}
    return reply('Sandbox API read HTTP '+r.status+'; code '+code);
   }catch{return reply('Sandbox API read transport error',502)}
  }
  if(fields.get('action')==='studio'){
   return new Response(renderBookStore({lang:'en',mode:'sandbox',purchaseOpen:true,access}),{headers:{...safeHeader,'Referrer-Policy':'same-origin','Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; style-src 'unsafe-inline'; script-src 'self';"}});
  }
  if(fields.get('action')!=='create')return reply('Unknown action',400);
  const draft=validateBookDraft(fields);
  if(!draft)return reply('Invalid or incomplete personalized test draft',400);
  const id=crypto.randomUUID(), quote={id,cents:100,currency:'USD'};
  if(!await addSandboxOrder(db,{...quote,priceId:PRICE,productId:PRODUCT})||!await putSandboxDraft(db,id,draft)||!await claimSandboxCreation(db,id))return reply('Unable to start test',409);
  let p;
  try{p=await createBookSandboxCheckout({quote,priceByCents:{100:PRICE},apiKey:env.BOOK_PADDLE_SANDBOX_API_KEY,origin});}
  catch(e){
   const code=/^sandbox-(?:http-\\d{3}-[a-z0-9_]{1,80}|transport-error)$/.test(e?.message??'')?e.message:'sandbox-response-needs-reconciliation';
   return reply('Provider response needs reconciliation; do not blindly retry. Code: '+code+'; Test reference: '+id,502)
  }
  if(!await bindSandboxTransaction(db,{id,...p}))return reply('Binding failed; reconcile test reference: '+id,409);
  return new Response(null,{status:303,headers:{...safeHeader,Location:origin+CHECKOUT+'?_ptxn='+p.transactionId}});
 }catch{return reply('Sandbox setup not ready',503)}
}

