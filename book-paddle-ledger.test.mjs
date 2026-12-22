import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {BOOK_SANDBOX_PROJECT} from './book-paddle-sandbox.mjs';
import {initBookSandboxLedger,addSandboxOrder,claimSandboxCreation,bindSandboxTransaction,recordVerifiedBookSandboxEvent} from './book-paddle-ledger.mjs';
const p=(prefix,c)=>prefix+'_'+c.repeat(26);
const o={id:'84cbc55d-3bf0-46ce-814f-a80f7fe3076e',cents:100,currency:'USD',priceId:p('pri','a'),productId:p('pro','b'),transactionId:p('txn','c')};
function makeDb(){
 const d=new DatabaseSync(':memory:');d.exec('PRAGMA foreign_keys=ON;');
 function prepare(sql,args=[]){return {bind:(...v)=>prepare(sql,v),run:()=>({meta:{changes:d.prepare(sql).run(...args).changes}}),first:()=>d.prepare(sql).get(...args)};}
 return {prepare,batch:async st=>{d.exec('BEGIN');try{const x=st.map(s=>s.run());d.exec('COMMIT');return x;}catch(e){d.exec('ROLLBACK');throw e;}}};
}
const event=(letter='d')=>({event_type:'transaction.completed',event_id:p('evt',letter),data:{
 id:o.transactionId,status:'completed',collection_mode:'automatic',currency_code:'USD',discount_id:null,
 custom_data:{project:BOOK_SANDBOX_PROJECT,order_id:o.id},
 items:[{quantity:1,price:{id:o.priceId,product_id:o.productId,billing_cycle:null,unit_price:{currency_code:'USD',amount:'100'}}}],
 details:{totals:{discount:'0',credit:'0',tax:'4',total:'104'}}
}});
test('a provider creation attempt is claimed once; order price cannot get switched', async()=>{
 const d=makeDb();await initBookSandboxLedger(d);
 assert.equal(await addSandboxOrder(d,o),true);assert.equal(await addSandboxOrder(d,{...o,cents:200}),false);
 assert.equal(await claimSandboxCreation(d,o.id),true);assert.equal(await claimSandboxCreation(d,o.id),false);
 assert.equal(await bindSandboxTransaction(d,{...o,priceId:p('pri','z')}),false);
 assert.equal(await bindSandboxTransaction(d,o),true);assert.equal(await bindSandboxTransaction(d,o),false);
 assert.equal(d.prepare('SELECT cents FROM book_paddle_sandbox_orders').first().cents,100);
});
test('an unbound or foreign payment cannot settle; repeated callbacks queue just once',async()=>{
 const d=makeDb();await initBookSandboxLedger(d);await addSandboxOrder(d,o);await claimSandboxCreation(d,o.id);
 assert.equal(await recordVerifiedBookSandboxEvent(d,event()),'unmatched');
 await bindSandboxTransaction(d,o);
 const foreign=event();foreign.data.custom_data.project='midnight';
 assert.equal(await recordVerifiedBookSandboxEvent(d,foreign),'unmatched');
 assert.equal(await recordVerifiedBookSandboxEvent(d,event()),'queued');
 assert.equal(await recordVerifiedBookSandboxEvent(d,event('e')),'already-recorded');
 assert.equal(d.prepare('SELECT count(*) n FROM book_paddle_sandbox_outbox').first().n,1);
 assert.equal(d.prepare('SELECT count(*) n FROM book_paddle_sandbox_events').first().n,1);
});
