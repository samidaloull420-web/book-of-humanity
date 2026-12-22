// Book of Humanity sandbox adapter. No live endpoint or route is enabled.
const PROVIDER = 'https://sandbox-api.paddle.com/transactions';
const idOK = (prefix, s) => typeof s === 'string' && new RegExp('^' + prefix + '_[a-z0-9]{26}$').test(s);
const orderOK = s => typeof s === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s);
const centsOK = n => [100,200,300].includes(n);
// Require an explicit dedicated test host; never infer it from a request Host header.
export function validBookSandboxOrigin(value) {
 if(typeof value!=='string')return null;
 try {
  const u=new URL(value);
  if(u.origin!==value||u.protocol!=='https:'||u.username||u.password||u.port)return null;
  if(u.hostname==='book-sandbox.onehumanitybook.com'||/^[a-z0-9-]+(?:\.[a-z0-9-]+)+\.workers\.dev$/.test(u.hostname))return u.origin;
 } catch {}
 return null;
}
export const BOOK_SANDBOX_PROJECT = 'book-of-humanity-usd-sandbox-v1';

// Pass a price map from the server config, never from the buyer's request.
// Supply a trusted quote first; persist it before attempting provider I/O.
export function makeBookCheckoutPayload(quote, priceByCents) {
 if (!orderOK(quote?.id) || !centsOK(quote?.cents) || quote.currency !== 'USD') throw Error('invalid-quote');
 const priceId = priceByCents?.[quote.cents];
 if (!idOK('pri',priceId)) throw Error('book-sandbox-price-not-configured');
 return { items:[{price_id:priceId, quantity:1}], collection_mode:'automatic', currency_code:'USD',
  custom_data:{project:BOOK_SANDBOX_PROJECT, order_id:quote.id} };
}

// Use only after a storage-backed single-attempt claim. A transport or response
// error may have created a transaction; reconcile and never blindly retry.
export async function createBookSandboxCheckout({quote,priceByCents,apiKey,origin,fetcher=fetch}) {
 const payload=makeBookCheckoutPayload(quote,priceByCents);
 if(!validBookSandboxOrigin(origin))throw Error('explicit-isolated-origin-required');
 payload.checkout={url:origin+'/book-sandbox-payment'};
 if (typeof apiKey!=='string' || !apiKey.startsWith('pdl_sdbx_apikey_')) throw Error('sandbox-key-required');
 let response;
 try{response=await fetcher(PROVIDER,{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
  headers:{authorization:'Bearer '+apiKey,'content-type':'application/json','paddle-version':'1'},
  body:JSON.stringify(payload)
 });}catch{throw Error('sandbox-transport-error')}
 if (!response.ok) {
  // Report only bounded machine error code and HTTP status to authenticated pilot.
  // Never expose provider details, request headers, secret, customer data, or body.
  let code='unclassified';
  try { const error=(await response.json())?.error?.code; if(typeof error==='string'&&/^[a-z0-9_]{1,80}$/.test(error))code=error; } catch {}
  throw Error('sandbox-http-'+response.status+'-'+code);
 }
 const t=(await response.json())?.data;
 if (!idOK('txn',t?.id)|| t.custom_data?.project!==BOOK_SANDBOX_PROJECT ||t.custom_data?.order_id!==quote.id ||
  t.currency_code!=='USD'||!['draft','ready'].includes(t.status)) throw Error('sandbox-checkout-reconciliation-required');
 // Send only the transaction ID to the approved local test client; no arbitrary links.
 return {transactionId:t.id, priceId:payload.items[0].price_id};
}

// Caller must verify Paddle's signature and freshness on the raw body using
// the official verifier, and consume event/transaction IDs atomically in storage.
// No order is fulfilled by this function. Validate base price separate from tax.
export function bookSettlementMatch(event,order) {
 const t=event?.data, line=t?.items?.[0], p=line?.price;
 return Boolean(idOK('evt',event?.event_id)&&event?.event_type==='transaction.completed' &&
  t?.status==='completed'&& t.collection_mode==='automatic' && idOK('txn',order?.transactionId) &&
  t.id===order.transactionId && orderOK(order?.id)&& t.custom_data?.order_id===order.id &&
  t.custom_data?.project===BOOK_SANDBOX_PROJECT && t.currency_code==='USD' &&
  Array.isArray(t.items)&& t.items.length===1 && line?.quantity===1 && idOK('pri',order?.priceId) && p?.id===order.priceId &&
  idOK('pro',order?.productId)&&p.product_id===order.productId&&p.billing_cycle===null &&
  centsOK(order?.cents)&&p.unit_price?.currency_code==='USD'&&p.unit_price?.amount===String(order.cents) &&
  t.discount_id===null && t.details?.totals?.discount==='0' && t.details?.totals?.credit==='0');
}
