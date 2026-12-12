import test from "node:test";
import assert from "node:assert/strict";
import {tronLogAddress, verifyBookManualReceipt} from "./book-manual-match.mjs";

const wallet = "TVjQthf4jwhr6NpgkPJuGsumfc1doBx31u";
const campaign = "TXbk4xLduGjzcDdqg5iyVkzxrxbbA7hMV1";
const payer = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t"; // public format fixture only
const now = 1800000050000;
const txid = "a".repeat(64);
const order = {reference:"BOH-A1B2C3D4E5F6G7H8",txid,verifiedPayer:payer,issuedAt:now-3000,expiresAt:now+1000};
const topic = address => tronLogAddress(address).padStart(64,"0");
const log = {address:"a614f803b6fd780986a42c78ec9c7f77e6ded13c",topics:["ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",topic(payer),topic(wallet)],data:(10000000).toString(16).padStart(64,"0")};
const receipt = {id:txid,blockNumber:100,blockTimeStamp:now-1000,receipt:{result:"SUCCESS"},log:[log]};
const cases = [
 ["matched",receipt,order,wallet],
 ["invalid-order",receipt,{...order,reference:""},wallet],
 ["attribution-required",receipt,{...order,verifiedPayer:undefined},wallet],
 ["invalid-book-wallet",receipt,order,campaign],
 ["invalid-book-wallet",receipt,order,wallet.slice(0,-1)+"2"],
 ["not-confirmed",{},order,wallet],
 ["not-confirmed",{...receipt,id:"b".repeat(64)},order,wallet],
 ["execution-failed",{...receipt,receipt:{result:"FAILED"}},order,wallet],
 ["outside-window",{...receipt,blockTimeStamp:now-5000},order,wallet],
 ["no-unique-usdt-transfer",{...receipt,log:[log,log]},order,wallet],
 ["no-unique-usdt-transfer",{...receipt,log:[{...log,address:"c".repeat(40)}]},order,wallet],
 ["wrong-recipient",{...receipt,log:[{...log,topics:[log.topics[0],topic(payer),topic(campaign)]}]},order,wallet],
 ["wrong-payer",{...receipt,log:[{...log,topics:[log.topics[0],topic(campaign),topic(wallet)]}]},order,wallet],
 ["wrong-amount",{...receipt,log:[{...log,data:"1".padStart(64,"0")}]},order,wallet],
];
for (const [want,r,o,w] of cases) test(want,()=>assert.equal(verifyBookManualReceipt(r,o,w,now),want));

import {DatabaseSync} from "node:sqlite";
import {initBookManualOrders,createBookManualOrder,matchBookManualOrder,deliverBookManualOrder} from "./book-manual-orders.mjs";
test("private email order: wrong claimant, duplicate TXID, correct page and branded email, no resend",async()=>{
  using raw = new DatabaseSync(":memory:");
  const db = {prepare(sql) {let args=[];return {
    bind(...v){args=v;return this},
    run(){return {meta:raw.prepare(sql).run(...args)}},
    first(){return raw.prepare(sql).get(...args) ?? null}
  }}};
  await initBookManualOrders(db);
  const buyer = {email:"buyer@example.invalid",name:"اسم تجريبي",country:"Test",message:"رسالة وهمية",lang:"ar",payer};
  const a = await createBookManualOrder(db,buyer,now-5000);
  const b = await createBookManualOrder(db,{...buyer,email:"other@example.invalid",name:"Other buyer"},now-5000);
  const poll = async () => receipt;
  assert.equal(await matchBookManualOrder(db,{ref:a.ref,txid,email:"other@example.invalid"},poll,wallet,now),"review");
  assert.equal(await matchBookManualOrder(db,{ref:a.ref,txid,email:buyer.email},poll,wallet,now),"matched");
  assert.equal(await matchBookManualOrder(db,{ref:b.ref,txid:txid.toUpperCase(),email:"other@example.invalid"},poll,wallet,now),"review");
  let sent = 0;
  const handlers = {
    render:async row=>{assert.equal(row.name,buyer.name);assert.equal(row.message,buyer.message);return {content:btoa("%PDF-1.4 fixture")}},
    send:async (message,key)=> {
      assert.equal(message.from,"The Book of Humanity <support@onehumanitybook.com>");
      assert.equal(message.reply_to,"support@onehumanitybook.com");
      assert.deepEqual(message.to,[buyer.email]);
      assert.equal(message.attachments[0].filename,a.ref+".pdf");
      assert.equal(key,"book-manual-"+a.ref);
      sent++;
      return "fixture-accepted";
    }
  };
  assert.equal(await deliverBookManualOrder(db,b.ref,handlers),"hold");
  assert.equal(await deliverBookManualOrder(db,a.ref,handlers),"accepted");
  assert.equal(await deliverBookManualOrder(db,a.ref,handlers),"hold");
  assert.equal(sent,1);
});
