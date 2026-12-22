import {bookDraftSchema} from './book-personalization.mjs';
import {bookSettlementMatch} from './book-paddle-sandbox.mjs';
// Sandbox tables only. Public routes and sending remain disconnected.
export const bookSandboxSchema=[
 bookDraftSchema,
 'CREATE TABLE IF NOT EXISTS book_paddle_sandbox_orders(id TEXT PRIMARY KEY, cents INTEGER NOT NULL CHECK(cents IN (100,200,300)), currency TEXT NOT NULL CHECK(currency=\'USD\'), price_id TEXT NOT NULL, product_id TEXT NOT NULL, transaction_id TEXT UNIQUE, state TEXT NOT NULL DEFAULT \'new\' CHECK(state IN (\'new\',\'creating\',\'ready\',\'paid\')), CHECK((state IN (\'new\',\'creating\') AND transaction_id IS NULL) OR (state IN (\'ready\',\'paid\') AND transaction_id IS NOT NULL)))',
 'CREATE TABLE IF NOT EXISTS book_paddle_sandbox_events(event_id TEXT PRIMARY KEY, order_id TEXT UNIQUE NOT NULL REFERENCES book_paddle_sandbox_orders(id), transaction_id TEXT UNIQUE NOT NULL)',
 'CREATE TABLE IF NOT EXISTS book_paddle_sandbox_outbox(order_id TEXT PRIMARY KEY REFERENCES book_paddle_sandbox_orders(id), state TEXT NOT NULL DEFAULT \'queued\' CHECK(state=\'queued\'))'
];
export async function initBookSandboxLedger(db){
 return db.batch(bookSandboxSchema.map(sql=>db.prepare(sql)));
}
// Reserve against a server-generated quote. IDs must come from test configuration.
export async function addSandboxOrder(db,q){
 const r=await db.prepare('INSERT OR IGNORE INTO book_paddle_sandbox_orders(id,cents,currency,price_id,product_id) VALUES(?,?,?,?,?)').bind(q.id,q.cents,q.currency,q.priceId,q.productId).run();
 return Boolean(r.meta.changes);
}
// If provider creation is ambiguous leave in creating for reconciliation, not re-call.
export async function claimSandboxCreation(db,id){
 const r=await db.prepare("UPDATE book_paddle_sandbox_orders SET state='creating' WHERE id=? AND state='new'").bind(id).run();
 return Boolean(r.meta.changes);
}
export async function bindSandboxTransaction(db,{id,priceId,transactionId}){
 if(!/^txn_[a-z0-9]{26}$/.test(transactionId??''))return false;
 const r=await db.prepare("UPDATE book_paddle_sandbox_orders SET state='ready',transaction_id=? WHERE id=? AND price_id=? AND state='creating'").bind(transactionId,id,priceId).run();
 return Boolean(r.meta.changes);
}
// verifiedEvent must have passed official Paddle authenticity/freshness checks upstream.
export async function recordVerifiedBookSandboxEvent(db,verifiedEvent){
 const t=verifiedEvent?.data;
 if(typeof t?.id!=='string')return 'unmatched';
 const o=await db.prepare('SELECT id,cents,currency,price_id AS priceId,product_id AS productId,transaction_id AS transactionId,state FROM book_paddle_sandbox_orders WHERE transaction_id=?').bind(t.id).first();
 if(!bookSettlementMatch(verifiedEvent,o))return 'unmatched';
 if(o.state==='paid')return 'already-recorded';
 if(o.state!=='ready')return 'unmatched';
 const array=await db.batch([
  db.prepare("INSERT OR IGNORE INTO book_paddle_sandbox_events(event_id,order_id,transaction_id) SELECT ?,id,transaction_id FROM book_paddle_sandbox_orders WHERE id=? AND state='ready'").bind(verifiedEvent.event_id,o.id),
  db.prepare("UPDATE book_paddle_sandbox_orders SET state='paid' WHERE id=? AND state='ready' AND EXISTS(SELECT 1 FROM book_paddle_sandbox_events WHERE event_id=? AND order_id=?)").bind(o.id,verifiedEvent.event_id,o.id),
  db.prepare("INSERT OR IGNORE INTO book_paddle_sandbox_outbox(order_id) SELECT id FROM book_paddle_sandbox_orders WHERE id=? AND state='paid'").bind(o.id)
 ]);
 if(array[1].meta.changes)return 'queued';
 const current=await db.prepare('SELECT state FROM book_paddle_sandbox_orders WHERE id=?').bind(o.id).first();
 return current?.state==='paid'?'already-recorded':'reconciliation-required';
}

