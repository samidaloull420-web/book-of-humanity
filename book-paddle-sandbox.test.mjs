import assert from 'node:assert/strict';
import {test} from 'node:test';
import {makeBookCheckoutPayload,createBookSandboxCheckout,bookSettlementMatch,BOOK_SANDBOX_PROJECT,validBookSandboxOrigin} from './book-paddle-sandbox.mjs';
const id=(s,x)=>s+'_'+x.repeat(26);
const origin='https://book-pilot.example.workers.dev';
const quote={id:'84cbc55d-3bf0-46ce-814f-a80f7fe3076e',cents:100,currency:'USD'};
const priceId=id('pri','a'), productId=id('pro','b'), transactionId=id('txn','c');
const order={...quote,priceId,productId,transactionId};
const event=()=>({event_id:id('evt','d'),event_type:'transaction.completed',data:{
 id:transactionId,status:'completed',collection_mode:'automatic',currency_code:'USD',discount_id:null,
 custom_data:{project:BOOK_SANDBOX_PROJECT,order_id:quote.id},
 items:[{quantity:1,price:{id:priceId,product_id:productId,billing_cycle:null,unit_price:{amount:'100',currency_code:'USD'}}}],
 details:{totals:{discount:'0',credit:'0',tax:'5',total:'105'}}
}});
test('checkout uses the server quote and only one price',()=>{
 const x=makeBookCheckoutPayload(quote,{100:priceId});
 assert.deepEqual(x.items,[{price_id:priceId,quantity:1}]);
 assert.throws(()=>makeBookCheckoutPayload({...quote,cents:1},{100:priceId}));
 assert.throws(()=>makeBookCheckoutPayload(quote,{}));
});
test('live key rejected before network request',async()=>{
 let fetches=0;
 await assert.rejects(createBookSandboxCheckout({quote,priceByCents:{100:priceId},apiKey:'pdl_live_apikey_mock',fetcher:async()=>{fetches++}}));
 assert.equal(fetches,0);
});
test('sandbox transaction returns only bound identifiers',async()=>{
 const result=await createBookSandboxCheckout({quote,priceByCents:{100:priceId},apiKey:'pdl_sdbx_apikey_mock',origin,
  fetcher:async(url,req)=>{assert.equal(url,'https://sandbox-api.paddle.com/transactions');
   assert.equal(req.redirect,'error');const payload=JSON.parse(req.body);assert.equal(payload.checkout.url,origin+'/book-sandbox-payment');
   return Response.json({data:{id:transactionId,status:'ready',currency_code:'USD',custom_data:payload.custom_data}});}
 });
 assert.deepEqual(result,{transactionId,priceId});
});
test('only a matching completed one-time transaction qualifies; tax does not look like a price change',()=>{
 assert.equal(bookSettlementMatch(event(),order),true);
 const variations=[
  e=>e.event_type='transaction.paid',e=>e.data.status='ready',e=>e.data.custom_data.project='midnight',
  e=>e.data.custom_data.order_id='other',e=>e.data.items[0].price.unit_price.amount='200',e=>e.data.items[0].quantity=2,
  e=>e.data.items[0].price.product_id=id('pro','z'),e=>e.data.currency_code='EUR',e=>e.data.details.totals.credit='25',
  e=>e.data.discount_id='dsc_offer',e=>e.data.items[0].price.billing_cycle={interval:'month'},
  e=>e.data.items.push(e.data.items[0]), e=>e.data.id=id('txn','x')
 ];
 for(const change of variations){const e=event();change(e);assert.equal(bookSettlementMatch(e,order),false);}
});

test('sandbox requires explicit isolated host',()=>{assert.equal(validBookSandboxOrigin(origin),origin);for(const wrong of [undefined,'https://onehumanitybook.com','https://midnight.onehumanitybook.com','http://book-pilot.example.workers.dev','https://book-pilot.example.workers.dev/path','https://book-pilot.example.workers.dev.evil.test'])assert.equal(validBookSandboxOrigin(wrong),null);});

test('diagnostic returns sanitized provider code, not secret or body', async()=>{await assert.rejects(createBookSandboxCheckout({quote,priceByCents:{100:priceId},apiKey:'pdl_sdbx_apikey_mock',origin,fetcher:async()=>Response.json({error:{code:'transaction_default_checkout_url_not_set',detail:'private data'}},{status:400})}),/sandbox-http-400-transaction_default_checkout_url_not_set/);});
