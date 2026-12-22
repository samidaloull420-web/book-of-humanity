import assert from 'node:assert/strict';
import test from 'node:test';
import {createHmac} from 'node:crypto';
import {bookPaddleWebhookVerified, handleBookPaddleTest,sendTestBundle} from './book-paddle-test.mjs';
const bytes=s=>new TextEncoder().encode(s);
import {DatabaseSync} from 'node:sqlite';
import {bookDraftSchema,validateBookDraft} from './book-personalization.mjs';
import {renderBookStore} from './book-storefront.mjs';
const origin='https://book-pilot.example.workers.dev';
const secret='synthetic-secret-for-unit-tests';
const now=1766085000000;
const sign=(s,n=now,sk=secret)=>{const ts=Math.floor(n/1000);return 'ts='+ts+';h1='+createHmac('sha256',sk).update(ts+':'+s).digest('hex');};
test('only authentic fresh raw bytes accepted; rotation signature support',async()=>{
 const raw='{"event_type":"transaction.completed", "tc":"ص"}';
 assert.equal(await bookPaddleWebhookVerified(bytes(raw),sign(raw),secret,now),true);
 assert.equal(await bookPaddleWebhookVerified(bytes(raw+' '),sign(raw),secret,now),false);
 assert.equal(await bookPaddleWebhookVerified(bytes(raw),sign(raw,now-301000),secret,now),false);
 assert.equal(await bookPaddleWebhookVerified(bytes(raw),sign(raw,now+61000),secret,now),false);
 assert.equal(await bookPaddleWebhookVerified(bytes(raw),sign(raw)+';ts=1234',secret,now),false);
 assert.equal(await bookPaddleWebhookVerified(bytes(raw),sign(raw,now,'another-synthetic-secret')+';'+sign(raw).split(';')[1],secret,now),true);
});
test('routes are closed in production by default and on unauthorized hosts',async()=>{
 const opaqueEnv={BOOK_PADDLE_TEST_MODE:'sandbox-only-v1'};
 for(const path of ['book-sandbox-pilot','book-sandbox-payment','book-sandbox-paddle-events','book-sandbox-payment.js']){
  assert.equal((await handleBookPaddleTest(new Request('https://onehumanitybook.com/'+path),opaqueEnv)).status,404);
 }
 assert.equal(await handleBookPaddleTest(new Request('https://onehumanitybook.com/'),opaqueEnv),null);
 const env={...opaqueEnv,BOOK_PADDLE_TEST_DB:{},BOOK_PADDLE_TEST_ORIGIN:origin,BOOK_PADDLE_PILOT_PASS:'synthetic-pilot-secret-long',BOOK_PADDLE_SANDBOX_API_KEY:'pdl_sdbx_apikey_mock',BOOK_PADDLE_SANDBOX_CLIENT_TOKEN:'test_mock',BOOK_PADDLE_SANDBOX_WEBHOOK_SECRET:secret};
 assert.equal((await handleBookPaddleTest(new Request('https://midnight.onehumanitybook.com/book-sandbox-payment.js'),env)).status,404);
 const r=await handleBookPaddleTest(new Request(origin+'/book-sandbox-payment.js'),env);
 assert.equal((await handleBookPaddleTest(new Request('https://onehumanitybook.com/book-sandbox-payment.js'),env)).status,404);
 assert.equal((await handleBookPaddleTest(new Request(origin+'/book-sandbox-payment.js'),{...env,BOOK_PADDLE_TEST_DB:undefined,DB:{}})).status,404);
 const form=await handleBookPaddleTest(new Request(origin+'/book-sandbox-pilot'),env);
 assert.equal(form.headers.get('Referrer-Policy'),'same-origin');
 assert.equal(form.headers.get('Content-Security-Policy').includes("form-action 'self'"),true);
 assert.match(await r.text(),/Paddle.Environment.set\("sandbox"\)/);
});
test('unsigned and cross-origin requests are rejected before touching persistence',async()=>{
 const env={BOOK_PADDLE_TEST_MODE:'sandbox-only-v1',BOOK_PADDLE_TEST_DB:{},BOOK_PADDLE_TEST_ORIGIN:origin,BOOK_PADDLE_PILOT_PASS:'synthetic-pilot-secret-long',BOOK_PADDLE_SANDBOX_API_KEY:'pdl_sdbx_apikey_mock',BOOK_PADDLE_SANDBOX_CLIENT_TOKEN:'test_mock',BOOK_PADDLE_SANDBOX_WEBHOOK_SECRET:secret};
 assert.equal((await handleBookPaddleTest(new Request(origin+'/book-sandbox-paddle-events',{method:'POST',body:'{}'}),env)).status,401);
 assert.equal((await handleBookPaddleTest(new Request(origin+'/book-sandbox-pilot',{method:'POST',headers:{Origin:'https://midnight.onehumanitybook.com','Content-Type':'application/x-www-form-urlencoded'},body:'action=create'}),env)).status,403);
});

function mailFixture(){
 const d=new DatabaseSync(':memory:');
 d.exec(bookDraftSchema);
 d.prepare('INSERT INTO book_paddle_sandbox_drafts VALUES(?,?,?,?,?)').run('paid-order','اسم خيالي','Palestine','رسالة خيالية للاختبار','ar');
 d.exec("CREATE TABLE book_paddle_sandbox_outbox(order_id TEXT PRIMARY KEY); INSERT INTO book_paddle_sandbox_outbox VALUES ('paid-order')");
 function prepare(sql,args=[]){return {bind:(...v)=>prepare(sql,v),run:()=>({meta:{changes:d.prepare(sql).run(...args).changes}}),first:()=>d.prepare(sql).get(...args)};}
 const db={prepare},env={BOOK_PADDLE_TEST_DB:db,MAIL_TEST_TO:'test@example.test',RESEND_API_KEY:'synthetic',BROWSER:{}};
 let sent=0;
 const provider=async(_,req)=>{sent++;assert.equal(JSON.parse(req.body).to[0],'test@example.test');return Response.json({id:'test-message'});};
 return {env,d,provider,get sent(){return sent}};
}
test('render lease lost after interrupted pre-send recovery; only the succeeding attempt sends',async()=>{
 const f=mailFixture();let time=1000,resolve;
 const first=sendTestBundle(f.env,'paid-order',{from:'test@example.test',render:()=>new Promise(r=>{resolve=r})},()=>time,f.provider);
 await new Promise(r=>setImmediate(r));
 time+=120001;
 const renderer={from:'test@example.test',render:async(env,kind,lang,record)=>{assert.equal(lang,'ar');assert.equal(record.name,'اسم خيالي');assert.equal(record.message,'رسالة خيالية للاختبار');assert.equal(record.country,'Palestine');return {content:'JVBERi0synthetic'};}};
 assert.equal(await sendTestBundle(f.env,'paid-order',renderer,()=>time,f.provider),'accepted');
 resolve({content:'JVBERi0synthetic'});
 assert.equal(await first,'render-lease-lost');
 assert.equal(await sendTestBundle(f.env,'paid-order',renderer,()=>time,f.provider),'already-claimed-or-not-paid');
 assert.equal(f.sent,1);
});
test('render failure recovers; an ambiguous send remains blocked for reconciliation',async()=>{
 const f=mailFixture();let time=1;
 const mail={from:'test@example.test',render:async()=>{throw Error('test')}};
 assert.equal(await sendTestBundle(f.env,'paid-order',mail,()=>time,f.provider),'render-failed');
 mail.render=async()=>({content:'JVBERi0synthetic'});
 assert.equal(await sendTestBundle(f.env,'unpaid-order',mail,()=>time,f.provider),'already-claimed-or-not-paid');
 assert.equal(await sendTestBundle(f.env,'paid-order',mail,()=>time,async()=>{throw Error('simulated network loss')}),'unknown');
 time+=1500000;
 assert.equal(await sendTestBundle(f.env,'paid-order',mail,()=>time,f.provider),'already-claimed-or-not-paid');
 assert.equal(f.sent,0);
});


test('personalized order draft validates unique fields and lengths; refuses invalid values',()=>{
 const input=new URLSearchParams({name:'  مثال ',country:'',message:'رسالة\nتجريبية',lang:'ar',consent:'yes'});
 assert.deepEqual(validateBookDraft(input),{name:'مثال',country:'',message:'رسالة\nتجريبية',lang:'ar'});
 input.append('name','other'); assert.equal(validateBookDraft(input),null);
 input.delete('name');input.set('name','x'.repeat(51));assert.equal(validateBookDraft(input),null);
 input.set('name','x');input.set('message',' ');assert.equal(validateBookDraft(input),null);
 input.set('message','Example');input.set('consent','no');assert.equal(validateBookDraft(input),null);
});
test('storefront is closed by default, escapes pilot access, no client-chosen price or email',()=>{
 const closed=renderBookStore({lang:'ar',mode:'preview',purchaseOpen:true});
 assert.match(closed,/<html lang="ar" dir="rtl">/);assert.doesNotMatch(closed,/<form/);
 const qa=renderBookStore({mode:'sandbox',purchaseOpen:true,access:'"><test>'});
 assert.match(qa,/src="\/book-sandbox-storefront\.js"/);assert.match(qa,/action="\/book-sandbox-pilot"/);assert.match(qa,/value="&quot;&gt;&lt;test&gt;"/);assert.doesNotMatch(qa,/name="(?:price|email|amount)"/);
 assert.doesNotMatch(renderBookStore({mode:'sandbox',purchaseOpen:true}),/<form/);
});
