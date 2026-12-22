import assert from 'node:assert/strict';
import test from 'node:test';
import {createHmac} from 'node:crypto';
import {bookPaddleWebhookVerified, handleBookPaddleTest} from './book-paddle-test.mjs';
const bytes=s=>new TextEncoder().encode(s);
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
 const env={...opaqueEnv,DB:{},BOOK_PADDLE_PILOT_PASS:'synthetic-pilot-secret-long',BOOK_PADDLE_SANDBOX_API_KEY:'pdl_sdbx_apikey_mock',BOOK_PADDLE_SANDBOX_CLIENT_TOKEN:'test_mock',BOOK_PADDLE_SANDBOX_WEBHOOK_SECRET:secret};
 assert.equal((await handleBookPaddleTest(new Request('https://midnight.onehumanitybook.com/book-sandbox-payment.js'),env)).status,404);
 const r=await handleBookPaddleTest(new Request('https://onehumanitybook.com/book-sandbox-payment.js'),env);
 assert.match(await r.text(),/Paddle.Environment.set\("sandbox"\)/);
});
test('unsigned and cross-origin requests are rejected before touching persistence',async()=>{
 const env={BOOK_PADDLE_TEST_MODE:'sandbox-only-v1',DB:{},BOOK_PADDLE_PILOT_PASS:'synthetic-pilot-secret-long',BOOK_PADDLE_SANDBOX_API_KEY:'pdl_sdbx_apikey_mock',BOOK_PADDLE_SANDBOX_CLIENT_TOKEN:'test_mock',BOOK_PADDLE_SANDBOX_WEBHOOK_SECRET:secret};
 assert.equal((await handleBookPaddleTest(new Request('https://onehumanitybook.com/book-sandbox-paddle-events',{method:'POST',body:'{}'}),env)).status,401);
 assert.equal((await handleBookPaddleTest(new Request('https://onehumanitybook.com/book-sandbox-pilot',{method:'POST',headers:{Origin:'https://midnight.onehumanitybook.com','Content-Type':'application/x-www-form-urlencoded'},body:'action=create'}),env)).status,403);
});
