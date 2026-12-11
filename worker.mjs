import {bindBookReceiver} from "./book-receiver.mjs";
import {bookReleaseState} from "./book-release.mjs";
import {initOwnerKucoin,createOwnerKucoin,confirmOwnerKucoin} from "./owner-kucoin.mjs";
import {initOwnerTransfer,createOwnerTransfer,confirmOwnerTransfer} from "./owner-transfer.mjs";
import {initEditionAccess,grantEditionAccess,buyerEditionPage} from "./edition-access.mjs";
import {initEdition,createEditionCandidate,editionPage,sealEdition,revokeEdition} from "./shared-edition.mjs";
import {MAX_RECEIPT_BYTES,receiptType,initReceiptIntake,submitReceipt,receiptQueue,claimReceiptAlert,finishReceiptAlert} from "./receipt-intake.mjs";
import {initRecovery,reserveRecovery,markRecoverySent,consumeRecovery} from "./document-recovery.mjs";
import {initExchangeReview,exchangeReviewQueue,approveExchangeReview} from "./exchange-review.mjs";
import {initScan,scanOne} from "./shared-reconcile.mjs";
import { initEditorial, decideEditorial, editorialPage } from "./editorial.mjs";
import { initShared,reserveShared,capacity as sharedCapacity,formatAmount as sharedFormatAmount,createSharedChallenge,verifySharedChallenge,extractSharedEvents,recordSharedEvent,submitExchangeClaim } from "./shared-wallet.mjs";
import { initDirectLedger,reserveDirectInvoice,bindDirectAddress,settleDirectReceipt } from "./direct-commerce.mjs";
import { humanityCampaignPrice } from "./campaign-pricing.mjs";
import { matchDedicatedReceipt } from "./dedicated-payments.mjs";
import { keccak256, toUtf8Bytes, recoverAddress, SigningKey, getBytes, encodeBase58, decodeBase58, toBeHex, HDNodeWallet, HDNodeVoidWallet } from "ethers";
async function tokenMatches(input, expected) {
  const encoder = new TextEncoder();
  const [a,b] = await Promise.all([input,expected].map(v=>crypto.subtle.digest("SHA-256",encoder.encode(v))));
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let difference = 0;
  for (let i=0;i<x.length;i++) difference |= x[i]^y[i];
  return difference === 0;
}

const officialHost = "onehumanitybook.com";
const pilotId = "owner-checkout-v1";
const sender = "The Book of Humanity <support@onehumanitybook.com>";
const esc = value => String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function pilotPage(body,status=200){
  return new Response('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>كتاب البشرية | التسجيل التجريبي</title><style>*{box-sizing:border-box}body{margin:0;background:#10151e;color:#f8f1e0;font:16px/1.7 system-ui,sans-serif}main{max-width:630px;margin:24px auto;padding:24px}h1,h2{color:#e5ca91}label{display:block;margin:12px 0}input:not([type=checkbox]),textarea{display:block;width:100%;padding:12px;border:1px solid #596474;background:#1c2533;color:white;border-radius:8px;font:inherit}button{width:100%;padding:14px;border:0;border-radius:8px;background:#e5ca91;color:#10151e;font:700 16px system-ui;cursor:pointer}small{color:#c4cedb}article{padding:22px;border:1px solid #b99a60;border-radius:10px;white-space:pre-wrap;overflow-wrap:anywhere}a{color:#e5ca91}</style><body><main><small dir="ltr">THE BOOK OF HUMANITY · FOUNDING EDITION 2026–2027</small><h1>اختبار التسجيل والطلب</h1><p>اختبار للمالك فقط. لا شراء ولا نشر ولا مدفوعات. استخدم بياناتاً تجريبية، لا بيانات عملاء.</p>'+body+'</main></body></html>',{status,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"same-origin","X-Robots-Tag":"noindex, nofollow","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
}
function checkoutChallenge(action){return '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script><div class="cf-turnstile" data-sitekey="'+turnstileSiteKey+'" data-action="'+action+'" data-theme="dark" data-size="flexible"></div>'}
const ownerField='<label>رمز الاختبار الخاص بالمالك<input type="password" name="token" minlength="24" maxlength="200" autocomplete="off" required></label>';
function startForm(message=""){
  return pilotPage((message?'<p>'+esc(message)+'</p>':'')+'<form method="post" action="/checkout-test"><input type="hidden" name="action" value="start">'+ownerField+'<label>الاسم الذي سيظهر في الكتاب<input name="name" maxlength="100" required></label><label>البريد الإلكتروني الخاص بالمشروع<input type="email" name="email" maxlength="254" dir="ltr" required></label><label>الدولة<input name="country" maxlength="80" required></label><label>رسالتك إلى البشرية<textarea name="message" rows="5" maxlength="1000" required></textarea></label><label><input type="checkbox" name="publication" value="yes" required> أوافق على استخدام هذه البيانات التجريبية لمحاكاة النشر.</label><label><input type="checkbox" name="testTerms" value="yes" required> أفهم أن هذه تجربة فقط وليست عملية شراء أو موافقة على شروط البيع النهائية.</label>'+checkoutChallenge('checkout_start')+'<button>إرسال رمز التحقق</button></form><p><a href="/checkout-test?step=verify">لدي رمز تحقق بالفعل</a></p>');
}
function verifyForm(message="",status=200){
  return pilotPage('<p>'+esc(message)+'</p><form method="post" action="/checkout-test"><input type="hidden" name="action" value="verify">'+ownerField+'<label>رمز التحقق الموجود في البريد<input name="code" maxlength="32" minlength="32" dir="ltr" autocomplete="one-time-code" required></label>'+checkoutChallenge('checkout_verify')+'<button>تأكيد البريد وإنشاء الطلب التجريبي</button></form><p><a href="/checkout-test">العودة إلى التسجيل</a></p>',status);
}
async function smallForm(request){
  if(!request.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"))return null;
  if(Number(request.headers.get("Content-Length")||0)>16384)return null;
  const reader=request.body?.getReader();if(!reader)return null;
  let count=0, parts=[];
  while(true){const {done,value}=await reader.read();if(done)break;count+=value.byteLength;if(count>16384){await reader.cancel();return null}parts.push(value)}
  const bytes=new Uint8Array(count);let pos=0;for(const p of parts){bytes.set(p,pos);pos+=p.length}
  return new URLSearchParams(new TextDecoder().decode(bytes));
}
async function hashCode(s){const buf=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));return Array.from(new Uint8Array(buf),x=>x.toString(16).padStart(2,"0")).join("")}
async function joinPilot(request,env){
  if(new URL(request.url).hostname!==officialHost)return new Response("Use the official domain",{status:403});
  if(request.method==="GET")return new URL(request.url).searchParams.get("step")==="verify"?verifyForm("أدخل الرمز من بريد المشروع."):startForm();
  if(request.method!=="POST")return pilotPage("طريقة غير مسموحة.",405);
  const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
  if(site==="cross-site"||(origin!==new URL(request.url).origin&&!((origin===null||origin==="null")&&site==="same-origin")))return pilotPage("افتح الصفحة مباشرة في Chrome.",403);
  if(!env.DB||!env.RESEND_API_KEY||!env.MAIL_TEST_TO||!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24||!env.TURNSTILE_SECRET_KEY)return pilotPage("إعدادات الاختبار غير مكتملة.",503);
  const form=await smallForm(request);const token=form?.get("token")||"";
  if(token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return pilotPage("رمز المالك غير صحيح. <a href=\"/checkout-test\">العودة</a>",403);
  const now=Math.floor(Date.now()/1000),action=form.get("action");
  if(!["start","verify"].includes(action))return pilotPage("طلب غير صالح.",400);
  const protection=await verifyTurnstile(request,env,form.get("cf-turnstile-response")||"",action==="start"?"checkout_start":"checkout_verify");
  if(!protection.ok)return action==="start"?startForm("لم ينجح التحقق الأمني. أعد المحاولة."):verifyForm("لم ينجح التحقق الأمني. أعد المحاولة.",403);
  try{
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS checkout_pilot (id TEXT PRIMARY KEY,order_ref TEXT NOT NULL UNIQUE,amount_microusd INTEGER NOT NULL DEFAULT 10000000 CHECK(amount_microusd=10000000),name TEXT NOT NULL,email TEXT NOT NULL,country TEXT NOT NULL,message TEXT NOT NULL,code_hash TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('sending','sent','failed','verified')),expires_at INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,consent_at INTEGER NOT NULL,verified_at INTEGER)").run();
    if(action==="start"){
      const name=(form.get("name")||"").trim(),email=(form.get("email")||"").trim().toLowerCase(),country=(form.get("country")||"").trim(),message=(form.get("message")||"").trim();
      if(!name||name.length>100||!country||country.length>80||!message||message.length>1000||email!==env.MAIL_TEST_TO.trim().toLowerCase()||form.get("publication")!=="yes"||form.get("testTerms")!=="yes")return startForm("تحقق من الحقول؛ يجب استخدام بريد المشروع فقط والموافقة على التجربة.");
      const code=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,"0")).join(""),digest=await hashCode(code);
      const claim=await env.DB.prepare("INSERT INTO checkout_pilot(id,order_ref,name,email,country,message,code_hash,state,expires_at,created_at,consent_at) VALUES(?,?,?,?,?,?,?,'sending',?,?,?) ON CONFLICT(id) DO UPDATE SET order_ref=excluded.order_ref,name=excluded.name,email=excluded.email,country=excluded.country,message=excluded.message,code_hash=excluded.code_hash,state='sending',expires_at=excluded.expires_at,created_at=excluded.created_at,consent_at=excluded.consent_at,attempts=0,verified_at=NULL WHERE checkout_pilot.expires_at < ? AND checkout_pilot.state!='verified'").bind(pilotId,crypto.randomUUID(),name,email,country,message,digest,now+900,now,now,now).run();
      if(Number(claim.meta?.changes)!==1)return verifyForm("هناك اختبار سابق. استخدم رمز البريد إن كان صالحاً. الاختبار المكتمل لا يحتاج إلى إعادة.");
      let response;
      try{response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"humanity-checkout-pilot-"+digest},body:JSON.stringify({from:sender,to:[env.MAIL_TEST_TO],subject:"The Book of Humanity - Checkout verification test",text:"Your private participant test code: "+code+"\nValid for 15 minutes. No purchase or public page has been created."})})}catch{await env.DB.prepare("UPDATE checkout_pilot SET state='failed' WHERE id=? AND code_hash=?").bind(pilotId,digest).run();return pilotPage("تعذر الاتصال بخدمة البريد. راجع سجل Resend.",502)}
      await env.DB.prepare("UPDATE checkout_pilot SET state=? WHERE id=? AND code_hash=?").bind(response.ok?"sent":"failed",pilotId,digest).run();
      return response.ok?verifyForm("قبلت Resend طلب الإرسال. أدخل رمز التحقق الموجود في بريدك."):pilotPage("رفضت خدمة البريد الإرسال. راجع سجل Resend.",502);
    }
    if(action==="verify"){
      const code=(form.get("code")||"").trim().toLowerCase();if(!/^[0-9a-f]{32}$/.test(code))return verifyForm("أدخل الرمز كاملاً.",400);
      const digest=await hashCode(code);
      const result=await env.DB.prepare("UPDATE checkout_pilot SET state='verified',verified_at=?,code_hash='' WHERE id=? AND state='sent' AND expires_at>=? AND attempts<5 AND code_hash=?").bind(now,pilotId,now,digest).run();
      if(Number(result.meta?.changes)!==1){await env.DB.prepare("UPDATE checkout_pilot SET attempts=attempts+1 WHERE id=? AND state='sent' AND expires_at>=? AND attempts<5 AND code_hash<>?").bind(pilotId,now,digest).run();return verifyForm("الرمز غير صحيح أو منتهي الصلاحية أو سبق استخدامه.",400)}
      const row=await env.DB.prepare("SELECT order_ref,amount_microusd,name,country,message FROM checkout_pilot WHERE id=? AND state='verified'").bind(pilotId).first();
      if(!row)return pilotPage("حُفظ التحقق، لكن تعذرت المعاينة.",503);
      return pilotPage('<h2>نجح تسجيل المشارك والتحقق من بريده</h2><p>تم إنشاء طلب تجريبي معزول. لم يتم تحصيل أي مبلغ.</p><p>رقم الطلب التجريبي:</p><p dir="ltr" style="overflow-wrap:anywhere">'+esc(row.order_ref)+'</p><p>قيمة الطلب: 10 USDT — الدفع معطل حالياً.</p><article><small>معاينة تجريبية — غير صالحة للنشر</small><h2 dir="auto">'+esc(row.name)+'</h2><p dir="auto">'+esc(row.country)+'</p><p dir="auto">'+esc(row.message)+'</p><small>THE BOOK OF HUMANITY · PREVIEW</small></article>');
    }
    return pilotPage("طلب غير صالح.",400);
  }catch{return pilotPage("تعذر تنفيذ اختبار التسجيل. راجع سجل الخادم.",503)}
}

// Public site key only. Secret remains in the production Worker environment.
const turnstileSiteKey = "0x4AAAAAAGkDbNmCGl4DyRqm";
async function verifyTurnstile(request,env,token,action){
  if(!env.TURNSTILE_SECRET_KEY)return {ok:false,reason:"configuration"};
  if(typeof token!=="string"||!token||token.length>2048)return {ok:false,reason:"challenge"};
  try{
    const body=new URLSearchParams({secret:env.TURNSTILE_SECRET_KEY,response:token});
    const ip=request.headers.get("CF-Connecting-IP");if(ip)body.set("remoteip",ip);
    const response=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",body,signal:AbortSignal.timeout(10000)});
    if(!response.ok)return {ok:false,reason:"unavailable"};
    const result=await response.json();
    if(result.success===true&&result.hostname===officialHost&&result.action===action)return {ok:true};
    const errors=Array.isArray(result["error-codes"])?result["error-codes"]:[];
    return {ok:false,reason:errors.includes("invalid-input-secret")||errors.includes("missing-input-secret")?"configuration":errors.includes("internal-error")?"unavailable":"challenge"};
  }catch{return {ok:false,reason:"unavailable"}}
}
function turnstileTestPage(message="",status=200,showForm=true){
  const form=showForm?'<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script><form method="post" action="/security-test"><div class="cf-turnstile" data-sitekey="'+turnstileSiteKey+'" data-action="registration_test" data-theme="dark" data-size="flexible"></div><button type="submit">اختبار الحماية</button></form>':'<p><a href="/security-test">إعادة الاختبار</a></p>';
  return new Response('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>كتاب البشرية — اختبار الحماية</title><style>*{box-sizing:border-box}body{margin:0;background:#10151e;color:#f8f1e0;font:16px/1.8 system-ui,sans-serif}main{max-width:560px;margin:32px auto;padding:24px}h1,a{color:#e5ca91}button{display:block;width:100%;margin-top:20px;padding:14px;border:0;border-radius:8px;background:#e5ca91;color:#10151e;font:700 16px system-ui;cursor:pointer}</style><main><small dir="ltr">THE BOOK OF HUMANITY</small><h1>اختبار حماية التسجيل</h1><p>هذا الاختبار لا يسجل بيانات ولا يرسل بريداً ولا يستقبل دفعات.</p><p>'+esc(message)+'</p>'+form+'</main></html>',{status,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"same-origin","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; script-src https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
}
async function handleSecurityTest(request,env){
  const url=new URL(request.url);
  if(url.hostname!==officialHost)return new Response("Use the official domain",{status:403});
  if(request.method==="GET")return turnstileTestPage("أكمل التحقق من Cloudflare ثم اضغط زر الاختبار.");
  if(request.method!=="POST")return turnstileTestPage("طريقة الطلب غير مسموحة.",405,false);
  const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
  if(site==="cross-site"||(origin!==url.origin&&!((origin===null||origin==="null")&&site==="same-origin")))return turnstileTestPage("افتح الصفحة مباشرة في Chrome.",403,false);
  const form=await smallForm(request);
  const token=form?.get("cf-turnstile-response")||"";
  const result=await verifyTurnstile(request,env,token,"registration_test");
  if(result.ok)return turnstileTestPage("نجح التحقق الأمني من الخادم. تم التأكد من صحة رمز Turnstile والنطاق وإجراء الاختبار.",200,false);
  if(result.reason==="configuration")return turnstileTestPage("إعدادات مفتاح الحماية السري غير مكتملة أو غير صحيحة.",503,false);
  if(result.reason==="unavailable")return turnstileTestPage("تعذر الاتصال بخدمة التحقق. أعد فتح صفحة الاختبار.",503,false);
  return turnstileTestPage("لم ينجح التحقق الأمني. افتح اختباراً جديداً وأكمل التحقق.",403,false);
}


// Payment verifier foundation. No mainnet settlement or customer credit is enabled.
// Addresses below are public, checksum-validated TRON Base58Check payloads (20-byte log form).
const usdtContractHex="a614f803b6fd780986a42c78ec9c7f77e6ded13c";
const recipientHex="ed438cb602cacdae9e0d461cd2f31f19ad5456b9";
const transferTopic="ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const hex64=s=>typeof s==="string"&&/^[0-9a-f]{64}$/i.test(s);
function evaluateSolidReceipt(info,expected){
  // expected.sender must come from independently authenticated wallet ownership before live use.
  if(!hex64(expected.txid)||!/^[0-9a-f]{40}$/.test(expected.sender||"")||!Number.isSafeInteger(expected.amount)||expected.amount<=0||!Number.isSafeInteger(expected.issuedAt)||!Number.isSafeInteger(expected.expiresAt)||expected.expiresAt<=expected.issuedAt)return "invalid-order";
  if(!info||typeof info.id!=="string"||info.id.toLowerCase()!==expected.txid.toLowerCase()||!Number.isSafeInteger(info.blockNumber)||info.blockNumber<=0)return "not-confirmed";
  if(info.result==="FAILED"||info.receipt?.result!=="SUCCESS")return "execution-failed";
  if(!Number.isSafeInteger(info.blockTimeStamp)||info.blockTimeStamp<expected.issuedAt||info.blockTimeStamp>expected.expiresAt)return "outside-window";
  if(!Array.isArray(info.log))return "no-transfer";
  const relevant=info.log.filter(l=>typeof l?.address==="string"&&l.address.toLowerCase()===usdtContractHex&&Array.isArray(l.topics)&&typeof l.topics[0]==="string"&&l.topics[0].toLowerCase()===transferTopic);
  // Conservative first release: reject ambiguous multi-transfer receipts.
  if(relevant.length!==1)return "no-unique-usdt-transfer";
  const log=relevant[0];
  if(log.topics.length!==3||!hex64(log.topics[1])||!hex64(log.topics[2])||!hex64(log.data)||!/^0{24}/.test(log.topics[1])||!/^0{24}/.test(log.topics[2]))return "malformed-transfer";
  if(log.topics[2].slice(24).toLowerCase()!==recipientHex)return "wrong-recipient";
  if(log.topics[1].slice(24).toLowerCase()!==expected.sender)return "wrong-sender";
  if(BigInt("0x"+log.data)!==BigInt(expected.amount))return "wrong-amount";
  return "matched";
}
// Read-only mainnet adapter. Not exposed as a checkout endpoint; never marks an order paid.
async function fetchSolidReceipt(txid,env){
  if(!hex64(txid))throw new Error("invalid-txid");
  const headers={"Content-Type":"application/json"};
  if(env.TRON_GRID_API_KEY)headers["TRON-PRO-API-KEY"]=env.TRON_GRID_API_KEY;
  const res=await fetch("https://api.trongrid.io/walletsolidity/gettransactioninfobyid",{method:"POST",headers,body:JSON.stringify({value:txid.toLowerCase()}),signal:AbortSignal.timeout(10000)});
  if(!res.ok)throw new Error("provider-unavailable");
  return await res.json();
}
function paymentTestForm(){
  return pilotPage('<h2>اختبار منطق الدفع USDT – TRC20</h2><p>محاكاة فقط: لا تُرسل أي مبلغ. جميع الإيصالات اصطناعية وغير موجودة على الشبكة.</p><form method="post" action="/payment-test">'+ownerField+'<button>تشغيل اختبارات الدفع</button></form>');
}
async function handlePaymentTest(request,env){
  const url=new URL(request.url);
  if(url.hostname!==officialHost)return new Response("Use the official domain",{status:403});
  if(request.method==="GET")return paymentTestForm();
  if(request.method!=="POST")return pilotPage("طريقة غير مسموحة.",405);
  const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
  if(site==="cross-site"||(origin!==url.origin&&!((origin===null||origin==="null")&&site==="same-origin")))return pilotPage("افتح الصفحة مباشرة في Chrome.",403);
  if(!env.DB||!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24)return pilotPage("إعدادات الاختبار غير مكتملة.",503);
  const form=await smallForm(request),token=form?.get("token")||"";
  if(token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return pilotPage("رمز المالك غير صحيح.",403);
  try{
    const order=await env.DB.prepare("SELECT order_ref,amount_microusd FROM checkout_pilot WHERE id=? AND state='verified'").bind(pilotId).first();
    if(!order||order.amount_microusd!==10000000)return pilotPage("لم يوجد طلب تجريبي موثق بقيمة 10 USDT.",409);
    const time=Date.now(),txid="a".repeat(64),senderHex="b".repeat(40),topic=a=>"0".repeat(24)+a;
    const expected={txid,sender:senderHex,amount:order.amount_microusd,issuedAt:time-60000,expiresAt:time+60000};
    const log={address:usdtContractHex,topics:[transferTopic,topic(senderHex),topic(recipientHex)],data:BigInt(expected.amount).toString(16).padStart(64,"0")};
    const good={id:txid,blockNumber:1,blockTimeStamp:time,receipt:{result:"SUCCESS"},log:[log]};
    const altered=l=>({...good,log:[{...log,...l}]});
    const cases=[
      ["قبول إيصال محاكاة مطابق",good,"matched"],
      ["رفض معاملة غير مؤكدة",{},"not-confirmed"],
      ["رفض تنفيذ فاشل",{...good,result:"FAILED"},"execution-failed"],
      ["رفض عقد عملة غير USDT",altered({address:"c".repeat(40)}),"no-unique-usdt-transfer"],
      ["رفض محفظة مستلمة خاطئة",altered({topics:[transferTopic,topic(senderHex),topic("d".repeat(40))]}),"wrong-recipient"],
      ["رفض مرسل غير مطابق للطلب",altered({topics:[transferTopic,topic("e".repeat(40)),topic(recipientHex)]}),"wrong-sender"],
      ["رفض المبلغ الناقص",altered({data:9999999n.toString(16).padStart(64,"0")}),"wrong-amount"],
      ["رفض تحويل سابق للطلب",{...good,blockTimeStamp:time-120000},"outside-window"],
      ["رفض إيصال متعدد التحويلات",{...good,log:[log,log]},"no-unique-usdt-transfer"],
      ["رفض رقم معاملة مختلف",{...good,id:"f".repeat(64)},"not-confirmed"]
    ];
    const results=cases.map(([label,fixture,wanted])=>[label,evaluateSolidReceipt(fixture,expected)===wanted]);
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS payment_replay_test (txid TEXT PRIMARY KEY,order_id TEXT NOT NULL UNIQUE,run_id TEXT NOT NULL)").run();
    const run=crypto.randomUUID(),txA="test-"+run+"-a",txB="test-"+run+"-b",orderA="test-"+run+"-1",orderB="test-"+run+"-2";
    const add=(tx,ord)=>env.DB.prepare("INSERT OR IGNORE INTO payment_replay_test(txid,order_id,run_id) VALUES(?,?,?)").bind(tx,ord,run);
    const db=await env.DB.batch([add(txA,orderA),add(txA,orderB),add(txB,orderA),env.DB.prepare("DELETE FROM payment_replay_test WHERE run_id=?").bind(run)]);
    results.push(["قبول المطالبة الأولى في جدول الاختبار",Number(db[0].meta?.changes)===1],["رفض تكرار رقم المعاملة لطلب آخر",Number(db[1].meta?.changes)===0],["رفض إسناد تحويل ثان للطلب نفسه",Number(db[2].meta?.changes)===0],["إزالة بيانات اختبار التكرار",Number(db[3].meta?.changes)===1]);
    const count=results.filter(r=>r[1]).length;
    return pilotPage('<h2>نتيجة اختبار الدفع: '+count+' / '+results.length+'</h2><p>طلب المحاكاة: <span dir="ltr">'+esc(order.order_ref)+'</span></p><ul>'+results.map(([label,ok])=>'<li>'+(ok?'✓ ':'✗ ')+esc(label)+'</li>').join("")+'</ul><p>لم تُجرَ استعلامات حقيقية للشبكة، ولم يُحتسب أي دفع أو إيراد. اختبار ملكية المحفظة والربط الحي والتسليم لا يزال مطلوباً.</p>',count===results.length?200:500);
  }catch{return pilotPage("تعذر تشغيل اختبار الدفع. راجع سجل الخادم.",503)}
}


function liveTronForm(message="",status=200){
 return pilotPage('<h2>اختبار الاتصال الحي بشبكة TRON</h2><p>قراءة فقط من الشبكة العامة، دون تحويل أو تحصيل أموال.</p><p>'+esc(message)+'</p><form method="post" action="/tron-live-test">'+ownerField+'<button>فحص الشبكة الآن</button></form>',status);
}
async function handleTronLiveTest(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return new Response("Use the official domain",{status:403});
 if(request.method==="GET")return liveTronForm();
 if(request.method!=="POST")return liveTronForm("طريقة غير مسموحة.",405);
 const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
 if(site==="cross-site"||(origin!==url.origin&&!((origin===null||origin==="null")&&site==="same-origin")))return liveTronForm("افتح الصفحة مباشرة في Chrome.",403);
 if(!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24)return liveTronForm("إعدادات الاختبار غير مكتملة.",503);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return liveTronForm("رمز المالك غير صحيح.",403);
 const headers={"Content-Type":"application/json"};
 if(env.TRON_GRID_API_KEY)headers["TRON-PRO-API-KEY"]=env.TRON_GRID_API_KEY;
 try{
   const res=await fetch("https://api.trongrid.io/walletsolidity/getnowblock",{method:"POST",headers,body:"{}",signal:AbortSignal.timeout(10000)});
   if(!res.ok)return liveTronForm("رفض مزود الشبكة الاستعلام (HTTP "+res.status+"). راجع مفتاح TronGrid وحدود الخدمة.",502);
   const block=await res.json(),raw=block.block_header?.raw_data;
   if(!Number.isSafeInteger(raw?.number)||raw.number<=0||!Number.isSafeInteger(raw?.timestamp)||Math.abs(Date.now()-raw.timestamp)>300000||!hex64(block.blockID))return liveTronForm("وصل رد غير مكتمل أو غير حديث من مزود الشبكة.",502);
   const sample=Array.isArray(block.transactions)?block.transactions.find(tx=>hex64(tx?.txID)&&tx.raw_data?.contract?.some(c=>c.type==="TriggerSmartContract")):null;
   const base='<h2>نجح الاتصال الحي بكتلة مؤكدة</h2><p>رقم الكتلة: '+esc(raw.number)+'</p><p>وقت الكتلة UTC: <span dir="ltr">'+esc(new Date(raw.timestamp).toISOString())+'</span></p>';
   if(!sample)return pilotPage(base+'<p>لا توجد معاملة عقد ذكي مناسبة في هذه الكتلة. اختبار قراءة الإيصال لم يكتمل.</p><p><a href="/tron-live-test">إعادة الفحص</a></p>');
   const receipt=await fetchSolidReceipt(sample.txID,env);
   if(receipt?.id?.toLowerCase()!==sample.txID.toLowerCase()||receipt.blockNumber!==raw.number)return pilotPage(base+'<p>لم تتطابق بيانات إيصال المعاملة مع الكتلة؛ لم ينجح اختبار قراءة الإيصال.</p><p><a href="/tron-live-test">إعادة الفحص</a></p>',502);
   return pilotPage(base+'<h2>نجحت قراءة إيصال معاملة حقيقية مؤكدة</h2><p>معاملة عامة مختارة من الكتلة، وليست دفعة للمشروع.</p><p dir="ltr" style="overflow-wrap:anywhere">'+esc(sample.txID)+'</p><p>نتيجة التنفيذ: '+esc(receipt.receipt?.result||"غير محددة")+'</p><p>لم تُسجل أي مدفوعات. لا يزال إثبات ملكية محفظة المشتري وربط الدفع بالطلب والتسليم مطلوباً.</p>');
 }catch{return liveTronForm("تعذر إكمال الاتصال أو قراءة الإيصال من TronGrid. تحقق من حالة الخدمة والمفتاح.",503)}
}


// Isolated settlement and delivery rehearsal. Synthetic receipts never enter live sales tables.
function deliveryForm(message="",status=200){
  return pilotPage('<h2>اختبار ربط الدفع والتسليم</h2><p>محاكاة دفع فقط. سترسل صفحة وشهادة تجريبيتان إلى بريد المشروع الرسمي، ولا يتم تحويل أي مال.</p><p>'+esc(message)+'</p><form method="post" action="/delivery-test">'+ownerField+'<button>تشغيل دورة التسليم التجريبية</button></form>',status);
}
function sampleDocuments(row){
  const ref=esc(row.order_ref),name=esc(row.name),country=esc(row.country),message=esc(row.message).replace(/\n/g,"<br>");
  return '<div style="font-family:Georgia,serif;color:#222;max-width:650px;margin:auto"><div style="border:3px double #a68543;padding:25px;text-align:center"><p style="color:#805d27">THE BOOK OF HUMANITY · FOUNDING EDITION</p><h1>Certificate of Participation</h1><p>DEMONSTRATION ONLY — NOT A PAID CERTIFICATE</p><h2 dir="auto">'+name+'</h2><p dir="auto">'+country+'</p><p>Sample certificate: DEMO-'+ref+'</p></div><div style="border:1px solid #a68543;padding:25px;margin-top:20px"><p style="color:#805d27">SAMPLE PAGE · NOT FOR PUBLICATION</p><h2 dir="auto">'+name+'</h2><p dir="auto">'+country+'</p><p dir="auto" style="white-space:pre-wrap;overflow-wrap:anywhere">'+message+'</p><p>One humanity. One book.</p></div><p>This is a private rehearsal. No money has been collected.</p></div>';
}
async function handleDeliveryTest(request,env){
  const url=new URL(request.url);
  if(url.hostname!==officialHost)return new Response("Use the official domain",{status:403});
  if(request.method==="GET")return deliveryForm();
  if(request.method!=="POST")return deliveryForm("طريقة غير مسموحة.",405);
  const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
  if(site==="cross-site"||(origin!==url.origin&&!((origin===null||origin==="null")&&site==="same-origin")))return deliveryForm("افتح الصفحة مباشرة في Chrome.",403);
  if(!env.DB||!env.RESEND_API_KEY||!env.MAIL_TEST_TO||!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24)return deliveryForm("إعدادات الاختبار غير مكتملة.",503);
  const form=await smallForm(request),token=form?.get("token")||"";
  if(token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return deliveryForm("رمز المالك غير صحيح.",403);
  try{
    const row=await env.DB.prepare("SELECT order_ref,name,email,country,message,amount_microusd FROM checkout_pilot WHERE id=? AND state='verified'").bind(pilotId).first();
    if(!row||row.amount_microusd!==10000000||row.email!==env.MAIL_TEST_TO.trim().toLowerCase())return deliveryForm("لا يوجد طلب تجريبي موثق ومطابق لبريد المشروع.",409);
    await env.DB.batch([
      env.DB.prepare("CREATE TABLE IF NOT EXISTS delivery_demo_settlements (order_ref TEXT PRIMARY KEY, synthetic_txid TEXT NOT NULL UNIQUE, amount_microusd INTEGER NOT NULL CHECK(amount_microusd=10000000), created_at INTEGER NOT NULL)"),
      env.DB.prepare("CREATE TABLE IF NOT EXISTS delivery_demo_outbox (order_ref TEXT PRIMARY KEY REFERENCES delivery_demo_settlements(order_ref), document_html TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('pending','sending','accepted','provider_error','unknown')), provider_id TEXT)")
    ]);
    const now=Date.now(),txid=await hashCode("synthetic-delivery-receipt:"+row.order_ref),wallet="b".repeat(40),topic=a=>"0".repeat(24)+a;
    const expected={txid,sender:wallet,amount:row.amount_microusd,issuedAt:now-1000,expiresAt:now+1000};
    const log={address:usdtContractHex,topics:[transferTopic,topic(wallet),topic(recipientHex)],data:BigInt(expected.amount).toString(16).padStart(64,"0")};
    const receipt={id:txid,blockNumber:1,blockTimeStamp:now,receipt:{result:"SUCCESS"},log:[log]};
    const wrong={...receipt,log:[{...log,data:"0".repeat(64)}]};
    if(evaluateSolidReceipt(wrong,expected)==="matched"||evaluateSolidReceipt(receipt,expected)!=="matched")return deliveryForm("فشل فحص الإيصال الاصطناعي. لم تُنشأ وثائق.",500);
    const docs=sampleDocuments(row);
    const batch=await env.DB.batch([
      env.DB.prepare("INSERT OR IGNORE INTO delivery_demo_settlements(order_ref,synthetic_txid,amount_microusd,created_at) VALUES(?,?,?,?)").bind(row.order_ref,txid,row.amount_microusd,now),
      env.DB.prepare("INSERT OR IGNORE INTO delivery_demo_outbox(order_ref,document_html,state) SELECT order_ref,?,'pending' FROM delivery_demo_settlements WHERE order_ref=? AND synthetic_txid=? AND amount_microusd=?").bind(docs,row.order_ref,txid,row.amount_microusd)
    ]);
    const record=await env.DB.prepare("SELECT o.document_html,o.state FROM delivery_demo_outbox o JOIN delivery_demo_settlements s ON s.order_ref=o.order_ref WHERE o.order_ref=? AND s.synthetic_txid=?").bind(row.order_ref,txid).first();
    if(!record)return deliveryForm("لم يكتمل حفظ مستحقات الطلب التجريبي.",500);
    const claim=await env.DB.prepare("UPDATE delivery_demo_outbox SET state='sending' WHERE order_ref=? AND state='pending'").bind(row.order_ref).run();
    if(Number(claim.meta?.changes)!==1)return pilotPage('<h2>الطلب التجريبي موجود مسبقاً</h2><p>حالة إرسال الوثائق: '+esc(record.state)+'</p><p>لن تُكرر عملية الإرسال. راجع سجل البريد.</p>');
    let res;
    try{
      res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"humanity-delivery-demo-"+row.order_ref},body:JSON.stringify({from:sender,to:[env.MAIL_TEST_TO],subject:"The Book of Humanity - Sample certificate and page",html:record.document_html,text:"DEMONSTRATION ONLY. Sample certificate and page for "+row.name+" ("+row.country+"). "+row.message+"\nNo payment has been collected."}),signal:AbortSignal.timeout(10000)});
    }catch{
      await env.DB.prepare("UPDATE delivery_demo_outbox SET state='unknown' WHERE order_ref=? AND state='sending'").bind(row.order_ref).run();
      return deliveryForm("حُفظت الوثائق، لكن حالة الإرسال غير مؤكدة. راجع Resend قبل إعادة أي إرسال.",502);
    }
    let providerId=null;try{providerId=(await res.json()).id||null}catch{}
    await env.DB.prepare("UPDATE delivery_demo_outbox SET state=?,provider_id=? WHERE order_ref=? AND state='sending'").bind(res.ok?"accepted":"provider_error",providerId,row.order_ref).run();
    return pilotPage('<h2>تم ربط الطلب التجريبي بالإيصال الاصطناعي وإنشاء الوثائق</h2><p>رقم الطلب: <span dir="ltr" style="overflow-wrap:anywhere">'+esc(row.order_ref)+'</span></p><p>✓ رفض إيصال بمبلغ خاطئ<br>✓ حفظ الدفع الاصطناعي والوثائق في عملية قاعدة بيانات واحدة<br>✓ منع تكرار طلب الإرسال</p><p>'+ (res.ok?"قبلت Resend إرسال الشهادة والصفحة التجريبيتين. افحص بريد المشروع.":"رفضت Resend الإرسال. راجع سجل الخدمة.")+'</p><p>الوثائق في البريد بصيغة HTML للمعاينة، وليست ملفات PDF نهائية. لم يُسجل إيراد أو دفع حقيقي.</p>',res.ok?200:502);
  }catch{return deliveryForm("تعذر إكمال دورة التسليم التجريبية. راجع سجل الخادم.",503)}
}


// Minimal print PDF rehearsal, deliberately ASCII only. Final multilingual typesetting is not enabled.
function demoPDF(row,kind,paidPilot=false){
  const values=[row.name,row.country,row.message,row.order_ref].map(x=>String(x||""));
  if(values.some(x=>/[^\x20-\x7e\r\n\t]/.test(x)))throw new Error("multilingual-renderer-required");
  const [name,country,message,ref]=values.map(x=>x.replace(/[\r\n\t]+/g," ").trim());
  const q=x=>"("+String(x).replace(/([\\()])/g,"\\$1")+")";
  const ops=["0.98 0.96 0.91 rg 0 0 595 842 re f","0.57 0.43 0.23 RG 1.5 w 28 28 539 786 re S","0.57 0.43 0.23 RG 0.5 w 34 34 527 774 re S"];
  const line=(x,y,size,value,font="F1")=>ops.push("BT /"+font+" "+size+" Tf 0.12 0.15 0.19 rg 1 0 0 1 "+x+" "+y+" Tm "+q(value)+" Tj ET");
  const wrap=(str,max)=>{const lines=[];let cur="";for(const word of str.split(/\s+/)){const chunks=word.match(new RegExp(".{1,"+max+"}","g"))||[];for(const part of chunks){if(cur&&cur.length+1+part.length>max){lines.push(cur);cur=""}cur+=(cur?" ":"")+part}}if(cur)lines.push(cur);return lines};
  line(50,760,19,"THE BOOK OF HUMANITY","F2");
  line(50,733,12,"FOUNDING EDITION 2026-2027");
  ops.push("0.57 0.43 0.23 RG 1 w 50 710 m 545 710 l S");
  line(50,667,23,kind==="certificate"?"Certificate of Participation":"A Message to Humanity","F2");
  line(50,637,12,"DEMONSTRATION ONLY - NOT FOR PUBLICATION");
  let y=582;
  for(const v of wrap(name,28)){line(50,y,23,v,"F2");y-=31}
  y-=8;
  for(const v of wrap(country,48)){line(50,y,15,v);y-=21}
  y-=28;
  const words=kind==="certificate"?(paidPilot?"Private paid integration test. This sample is not a commercial receipt or final publication certificate.":"This sample acknowledges participation in the Book of Humanity. No purchase or payment has been made."):message;
  for(const v of wrap(words,58)){if(y<125)throw new Error("layout-overflow");line(50,y,13,v);y-=19}
  line(50,105,10,"DEMO ORDER: "+ref);
  line(50,76,11,"One humanity. One hope. One future.","F2");
  const stream=ops.join("\n")+"\n";
  const objects=[
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
    "<< /Length "+stream.length+" >>\nstream\n"+stream+"endstream"
  ];
  let pdf="%PDF-1.4\n";const offsets=[0];
  for(let i=0;i<objects.length;i++){offsets.push(pdf.length);pdf+=(i+1)+" 0 obj\n"+objects[i]+"\nendobj\n"}
  const xref=pdf.length;
  pdf+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
  return btoa(pdf);
}
function pdfTestForm(message="",status=200){
  return pilotPage('<h2>اختبار إرسال ملفات PDF</h2><p>ملفان تجريبيان قابلان للطباعة A4، باستخدام بيانات طلب المالك السابق باللغة الإنجليزية. لا توجد مدفوعات أو وثائق نهائية.</p><p>'+esc(message)+'</p><form method="post" action="/pdf-test">'+ownerField+'<button>إرسال الشهادة والصفحة PDF</button></form>',status);
}
async function handlePDFTest(request,env){
  const url=new URL(request.url);
  if(url.hostname!==officialHost)return new Response("Use the official domain",{status:403});
  if(request.method==="GET")return pdfTestForm();
  if(request.method!=="POST")return pdfTestForm("طريقة غير مسموحة.",405);
  const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
  if(site==="cross-site"||(origin!==url.origin&&!((origin===null||origin==="null")&&site==="same-origin")))return pdfTestForm("افتح الصفحة مباشرة في Chrome.",403);
  if(!env.DB||!env.RESEND_API_KEY||!env.MAIL_TEST_TO||!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24)return pdfTestForm("إعدادات الاختبار غير مكتملة.",503);
  const form=await smallForm(request),token=form?.get("token")||"";
  if(token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return pdfTestForm("رمز المالك غير صحيح.",403);
  try{
    const row=await env.DB.prepare("SELECT p.order_ref,p.name,p.email,p.country,p.message FROM checkout_pilot p JOIN delivery_demo_settlements s ON p.order_ref=s.order_ref JOIN delivery_demo_outbox o ON p.order_ref=o.order_ref WHERE p.id=? AND p.state='verified' AND o.state='accepted'").bind(pilotId).first();
    if(!row||row.email!==env.MAIL_TEST_TO.trim().toLowerCase())return pdfTestForm("لم يوجد طلب تجريبي مكتمل ومطابق.",409);
    let certificate,page;
    try{certificate=demoPDF(row,"certificate");page=demoPDF(row,"page")}catch{return pdfTestForm("البيانات لا تلائم محرك PDF التجريبي الإنجليزي. لم يُرسل أي ملف.",422)}
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS pdf_demo_outbox (order_ref TEXT PRIMARY KEY,state TEXT NOT NULL CHECK(state IN ('sending','accepted','provider_error','unknown')),provider_id TEXT)").run();
    const claim=await env.DB.prepare("INSERT OR IGNORE INTO pdf_demo_outbox(order_ref,state) VALUES(?,'sending')").bind(row.order_ref).run();
    if(Number(claim.meta?.changes)!==1){const old=await env.DB.prepare("SELECT state FROM pdf_demo_outbox WHERE order_ref=?").bind(row.order_ref).first();return pdfTestForm("سبق طلب إرسال هذه الوثائق. الحالة: "+(old?.state||"unknown")+". راجع البريد؛ لن يتكرر الإرسال.")}
    let res;
    try{
      res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"humanity-pdf-demo-"+row.order_ref},body:JSON.stringify({from:sender,to:[env.MAIL_TEST_TO],subject:"The Book of Humanity - Print PDF rehearsal",text:"Attached are two private demonstration PDFs. Not paid or valid for publication. No funds were collected.",attachments:[{filename:"Humanity-DEMO-certificate.pdf",content:certificate},{filename:"Humanity-DEMO-page.pdf",content:page}]}),signal:AbortSignal.timeout(10000)});
    }catch{await env.DB.prepare("UPDATE pdf_demo_outbox SET state='unknown' WHERE order_ref=?").bind(row.order_ref).run();return pdfTestForm("حالة الإرسال غير مؤكدة. راجع Resend قبل تكرار أي إرسال.",502)}
    let id=null;try{id=(await res.json()).id||null}catch{}
    await env.DB.prepare("UPDATE pdf_demo_outbox SET state=?,provider_id=? WHERE order_ref=?").bind(res.ok?"accepted":"provider_error",id,row.order_ref).run();
    return pilotPage('<h2>'+(res.ok?"تم إنشاء ملفي PDF وقبلت Resend إرسالهما":"تم إنشاء الملفات لكن رفضت Resend الإرسال")+'</h2><p>الشهادة والصفحة الشخصية بصيغة PDF منفصلة، مقاس A4، مع علامة التجربة.</p><p>افحص مرفقات بريد المشروع. هذه ليست الوثائق النهائية متعددة اللغات، ولم يتم تسجيل أي دفع.</p>',res.ok?200:502);
  }catch{return pdfTestForm("تعذر تشغيل اختبار PDF. راجع سجل الخادم.",503)}
}


// TIP-191 wallet ownership proof: a signed text message, not a transaction.
function tronMessageDigest(message){
  return keccak256(toUtf8Bytes("\x19TRON Signed Message:\n"+toUtf8Bytes(message).length+message));
}
function recoverTronSender(message,signature){
  if(typeof signature!=="string"||!/^0x[0-9a-fA-F]{130}$/.test(signature))return null;
  try{return recoverAddress(tronMessageDigest(message),signature).slice(2).toLowerCase()}catch{return null}
}
function walletChallengeMessage(order,nonce,expires,claimedAddress="TEST FIXTURE"){
  return "THE BOOK OF HUMANITY\nDomain: https://onehumanitybook.com\nPurpose: TEST wallet ownership only. No transaction or spending authorization.\nOrder: "+order+"\nClaimed sender: "+claimedAddress+"\nNetwork: TRON\nCurrency: USDT\nTest amount: 10 USDT\nRecipient: TXbk4xLduGjzcDdqg5iyVkzxrxbbA7hMV1\nNonce: "+nonce+"\nExpires (UTC): "+new Date(expires*1000).toISOString();
}
async function base58TronAddress(hex){
  const payload=getBytes("0x41"+hex),first=await crypto.subtle.digest("SHA-256",payload),second=await crypto.subtle.digest("SHA-256",first);
  const bytes=new Uint8Array(25);bytes.set(payload);bytes.set(new Uint8Array(second).slice(0,4),21);
  return encodeBase58(bytes);
}
async function validClaimedTronAddress(address){
  if(!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address))return false;
  try{
    const bytes=getBytes(toBeHex(decodeBase58(address),25));
    if(bytes[0]!==65)return false;
    const hex=Array.from(bytes.slice(1,21),x=>x.toString(16).padStart(2,"0")).join("");
    return await base58TronAddress(hex)===address;
  }catch{return false}
}
function walletProofForm(message="",status=200){
  return pilotPage('<h2>اختبار إثبات ملكية المحفظة</h2><p>الاختبار الأول يستخدم مفتاحاً اصطناعياً معروفاً للاختبار فقط، ولا يحتاج إلى فتح محفظتك. لا ترسل كلمات الاسترداد أو المفاتيح الخاصة ولا تحوّل أموالاً.</p><p>'+esc(message)+'</p><form method="post" action="/wallet-proof-test">'+ownerField+'<button name="action" value="selftest">تشغيل اختبار التوقيع الأمني</button><p><button type="button" id="connect-wallet">ربط محفظة TronLink</button></p><p id="wallet-status" role="status"></p><p><label>عنوان TRON العام (للاختبار الخارجي فقط)<input id="wallet-address" name="walletAddress" dir="ltr" maxlength="34"></label></p><p><button name="action" value="challenge">إنشاء رسالة توقيع لمحفظة خارجية (اختياري)</button></p></form><script src="/wallet-pilot.js" defer></script><p><a href="/owner-flow">متابعة حالة الطلب التجريبي</a></p>',status);
}
function signatureForm(row,message=""){
  return pilotPage('<h2>رسالة إثبات الملكية التجريبية</h2><p>وقّع النص التالي حرفياً باستخدام محفظة تدعم TIP-191، لا توقّع معاملة مالية. هذا الاختبار لا يتطلب أي دفع.</p><textarea id="wallet-message" readonly rows="10" dir="ltr">'+esc(row.message)+'</textarea><p>'+esc(message)+'</p><form method="post" action="/wallet-proof-test">'+ownerField+'<button type="button" id="sign-wallet">توقيع رسالة إثبات الملكية بالمحفظة</button><p id="wallet-status" role="status"></p><label>التوقيع العام الناتج من المحفظة<textarea id="wallet-signature" name="signature" dir="ltr" rows="3" maxlength="132" required></textarea></label><button name="action" value="verify">التحقق من التوقيع وربط المحفظة بالطلب التجريبي</button></form><script src="/wallet-pilot.js" defer></script>');
}
async function handleWalletProofTest(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return new Response("Use the official domain",{status:403});
 if(request.method==="GET")return walletProofForm();
 if(request.method!=="POST")return walletProofForm("طريقة غير مسموحة.",405);
 const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
 if(site==="cross-site"||(origin!==url.origin&&!((origin===null||origin==="null")&&site==="same-origin")))return walletProofForm("افتح الصفحة مباشرة في Chrome.",403);
 if(!env.DB||!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24)return walletProofForm("إعدادات الاختبار غير مكتملة.",503);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return walletProofForm("رمز المالك غير صحيح.",403);
 try{
  const order=await env.DB.prepare("SELECT order_ref,amount_microusd FROM checkout_pilot WHERE id=? AND state='verified'").bind(pilotId).first();
  if(!order||order.amount_microusd!==10000000)return walletProofForm("لا يوجد طلب تجريبي موثق.",409);
  const action=form.get("action"),now=Math.floor(Date.now()/1000);
  if(action==="selftest"){
   // Public, deliberately insecure test-only scalar 1; never used as a project or customer wallet.
   const fixtureKey=new SigningKey("0x"+"0".repeat(63)+"1");
   const expected="7e5f4552091a69125d5dfcb7b8c2659029395bdf";
   const message=walletChallengeMessage(order.order_ref,crypto.randomUUID(),now+300);
   const signature=fixtureKey.sign(tronMessageDigest(message)).serialized;
   const actual=recoverTronSender(message,signature);
   const altered=message.replace("Test amount: 10","Test amount: 11");
   const other=walletChallengeMessage(crypto.randomUUID(),crypto.randomUUID(),now+300);
   const checks=[
     ["مطابقة عنوان التوقيع التجريبي المعروف",actual===expected],
     ["رفض تغيير قيمة الطلب",recoverTronSender(altered,signature)!==expected],
     ["رفض نقل التوقيع إلى طلب آخر",recoverTronSender(other,signature)!==expected],
     ["رفض توقيع غير مكتمل",recoverTronSender(message,"0x1234")===null],
     ["مطابقة عنوان محفظة الاستقبال المشفر",await base58TronAddress(recipientHex)==="TXbk4xLduGjzcDdqg5iyVkzxrxbbA7hMV1"]
   ];
   const txid="a".repeat(64),topic=a=>"0".repeat(24)+a,time=Date.now();
   const expectation={txid,sender:actual,amount:10000000,issuedAt:time-1000,expiresAt:time+1000};
   const log={address:usdtContractHex,topics:[transferTopic,topic(expected),topic(recipientHex)],data:(10000000n).toString(16).padStart(64,"0")};
   const receipt={id:txid,blockNumber:1,blockTimeStamp:time,receipt:{result:"SUCCESS"},log:[log]};
   checks.push(["مطابقة مرسل الإيصال الاصطناعي لعنوان التوقيع",evaluateSolidReceipt(receipt,expectation)==="matched"],["رفض إيصال مرسل آخر",evaluateSolidReceipt({...receipt,log:[{...log,topics:[transferTopic,topic("b".repeat(40)),topic(recipientHex)]}]},expectation)==="wrong-sender"]);
   const count=checks.filter(x=>x[1]).length;
   return pilotPage('<h2>اختبار إثبات الملكية: '+count+' / '+checks.length+'</h2><ul>'+checks.map(([t,ok])=>'<li>'+(ok?'✓ ':'✗ ')+esc(t)+'</li>').join("")+'</ul><p>لم يتم ربط محفظة حقيقية أو تسجيل دفعة. الاختبار يستخدم توقيعاً اصطناعياً وإيصالاً اصطناعياً.</p>',count===checks.length?200:500);
  }
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS wallet_proof_demo_v2 (order_ref TEXT PRIMARY KEY,claimed_address TEXT NOT NULL,nonce TEXT NOT NULL,message TEXT NOT NULL,expires_at INTEGER NOT NULL,state TEXT NOT NULL CHECK(state IN ('pending','verified')),sender_hex TEXT,verified_at INTEGER)").run();
  if(action==="challenge"){
   const claimed=(form.get("walletAddress")||"").trim();
   if(!await validClaimedTronAddress(claimed))return walletProofForm("أدخل عنوان TRON عاماً وصحيحاً.",400);
   if(claimed===await base58TronAddress(recipientHex))return walletProofForm("استخدم محفظة اختبار منفصلة عن محفظة استقبال المشروع.",400);
   const nonce=crypto.randomUUID(),expires=now+600,msg=walletChallengeMessage(order.order_ref,nonce,expires,claimed);
   await env.DB.prepare("INSERT INTO wallet_proof_demo_v2(order_ref,claimed_address,nonce,message,expires_at,state) VALUES(?,?,?,?,?,'pending') ON CONFLICT(order_ref) DO UPDATE SET claimed_address=excluded.claimed_address,nonce=excluded.nonce,message=excluded.message,expires_at=excluded.expires_at WHERE wallet_proof_demo_v2.state='pending' AND (wallet_proof_demo_v2.expires_at<? OR wallet_proof_demo_v2.claimed_address=?)").bind(order.order_ref,claimed,nonce,msg,expires,now,claimed).run();
   const row=await env.DB.prepare("SELECT * FROM wallet_proof_demo_v2 WHERE order_ref=?").bind(order.order_ref).first();
   if(row.state==="verified")return walletProofForm("سبق ربط محفظة بهذا الطلب التجريبي.");
   if(row.claimed_address!==claimed)return walletProofForm("توجد رسالة اختبار سابقة لمحفظة مختلفة. أعد المحاولة بعد انتهاء صلاحيتها.",409);
   return signatureForm(row);
  }
  if(action==="verify"){
   const row=await env.DB.prepare("SELECT * FROM wallet_proof_demo_v2 WHERE order_ref=?").bind(order.order_ref).first();
   if(!row||row.state!=="pending"||row.expires_at<now)return walletProofForm("انتهت الرسالة أو سبق استعمالها. أنشئ رسالة جديدة إن أمكن.",409);
   const senderHex=recoverTronSender(row.message,(form.get("signature")||"").trim());
   if(!senderHex||await base58TronAddress(senderHex)!==row.claimed_address)return signatureForm(row,"التوقيع غير صالح أو لا يطابق عنوان المحفظة المحدد.");
   const update=await env.DB.prepare("UPDATE wallet_proof_demo_v2 SET state='verified',sender_hex=?,verified_at=? WHERE order_ref=? AND nonce=? AND state='pending' AND expires_at>=?").bind(senderHex,now,order.order_ref,row.nonce,now).run();
   if(Number(update.meta?.changes)!==1)return walletProofForm("سبق استخدام الرسالة أو انتهت صلاحيتها.",409);
   return pilotPage('<h2>تم تسجيل عنوان المحفظة المستعاد من التوقيع</h2><p dir="ltr">'+esc(await base58TronAddress(senderHex))+'</p><p>هذا ربط تجريبي فقط، ولم يتم اختبار تحويل فعلي. لا ترسل أموالاً.</p><p><a href="/owner-flow">متابعة حالة الطلب التجريبي</a></p>');
  }
  return walletProofForm("طلب غير صالح.",400);
 }catch{return walletProofForm("تعذر تنفيذ اختبار التوقيع. راجع سجل الخادم.",503)}
}


const walletPilotJS = String.raw`
(()=>{ "use strict";
const el=id=>document.getElementById(id);
const status=t=>{if(el("wallet-status"))el("wallet-status").textContent=t};
async function connect(){
  let web;
  if(window.tron && typeof window.tron.request==="function"){
    await window.tron.request({method:"eth_requestAccounts"});
    web=window.tron.tronWeb;
  }else if(window.tronLink && typeof window.tronLink.request==="function"){
    await window.tronLink.request({method:"tron_requestAccounts"});
    web=window.tronLink.tronWeb||window.tronWeb;
  }else{throw new Error("no-provider")}
  if(!web||!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(web.defaultAddress?.base58||""))throw new Error("no-account");
  return web;
}
async function run(button,work){
 button.disabled=true;
 try{await work()}catch(e){status(e?.message==="no-provider"?"لم يتم العثور على محفظة TronLink متوافقة في هذا المتصفح. يمكنك إكمال الاختبار الآلي من الصفحة السابقة دون محفظة.":"لم يكتمل طلب المحفظة. تحقق من اتصالها ومن موافقتك ثم أعد المحاولة.")}finally{button.disabled=false}
}
const c=el("connect-wallet");
if(c)c.addEventListener("click",()=>run(c,async()=>{const web=await connect();el("wallet-address").value=web.defaultAddress.base58;status("تم التعرف على العنوان العام. اضغط إنشاء رسالة التوقيع بعد إدخال رمز المالك.")}));
const b=el("sign-wallet");
if(b)b.addEventListener("click",()=>run(b,async()=>{
 const web=await connect(),msg=el("wallet-message").value;
 const line=msg.split("\n").find(x=>x.startsWith("Claimed sender: "));
 if(!line||line.slice("Claimed sender: ".length)!==web.defaultAddress.base58){status("المحفظة المتصلة لا تطابق عنوان الطلب.");return}
 if(!msg.includes("Purpose: TEST wallet ownership only. No transaction or spending authorization.")||typeof web.trx?.signMessageV2!=="function"){status("هذه المحفظة لا تدعم توقيع رسالة الاختبار.");return}
 const sig=await web.trx.signMessageV2(msg);
 if(typeof sig!=="string"||!/^0x[0-9a-fA-F]{130}$/.test(sig)){status("لم يرجع توقيع صالح.");return}
 el("wallet-signature").value=sig;status("تم توقيع الرسالة فقط. أدخل رمز المالك ثم اضغط التحقق من التوقيع. لم يتم إرسال معاملة.");
}));
})();
`;
function ownerFlowForm(message="",status=200){
 return pilotPage('<h2>مركز متابعة دورة الشراء</h2><p>يعرض حالة الطلب التجريبي الفعلية من قاعدة البيانات. لا توجد مبيعات حقيقية.</p><p>'+esc(message)+'</p><form method="post" action="/owner-flow">'+ownerField+'<button>عرض حالة الطلب</button></form>',status);
}
async function handleOwnerFlow(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return new Response("Use the official domain",{status:403});
 if(request.method==="GET")return ownerFlowForm();
 if(request.method!=="POST")return ownerFlowForm("طريقة غير مسموحة.",405);
 const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
 if(site==="cross-site"||(origin!==url.origin&&!((origin===null||origin==="null")&&site==="same-origin")))return ownerFlowForm("افتح الصفحة مباشرة في Chrome.",403);
 if(!env.DB||!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24)return ownerFlowForm("إعدادات الاختبار غير مكتملة.",503);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return ownerFlowForm("رمز المالك غير صحيح.",403);
 try{
  const tables=await env.DB.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name IN ('checkout_pilot','wallet_proof_demo_v2','delivery_demo_settlements','delivery_demo_outbox','pdf_demo_outbox')").all();
  const names=new Set((tables.results||[]).map(x=>x.name));
  const read=async(table,sql,ref)=>names.has(table)?env.DB.prepare(sql).bind(ref).first():null;
  const order=await read("checkout_pilot","SELECT order_ref,state,name,country,amount_microusd FROM checkout_pilot WHERE id=?",pilotId);
  if(!order)return pilotPage('<h2>لا يوجد طلب تجريبي</h2><a href="/checkout-test">ابدأ التسجيل التجريبي</a>');
  const ref=order.order_ref;
  const [wallet,settlement,mail,pdf]=await Promise.all([
    read("wallet_proof_demo_v2","SELECT state,claimed_address,expires_at FROM wallet_proof_demo_v2 WHERE order_ref=?",ref),
    read("delivery_demo_settlements","SELECT order_ref FROM delivery_demo_settlements WHERE order_ref=?",ref),
    read("delivery_demo_outbox","SELECT state FROM delivery_demo_outbox WHERE order_ref=?",ref),
    read("pdf_demo_outbox","SELECT state FROM pdf_demo_outbox WHERE order_ref=?",ref)
  ]);
  const checks=[
   ["الطلب التجريبي والتحقق من البريد",order.state==="verified","/checkout-test"],
   ["ربط عنوان محفظة بتوقيع فعلي",wallet?.state==="verified","/wallet-proof-test"],
   ["حفظ إيصال الدفع الاصطناعي",!!settlement,"/delivery-test"],
   ["قبول إرسال نموذج الوثائق HTML",mail?.state==="accepted","/delivery-test"],
   ["قبول إرسال ملفي PDF التجريبيين",pdf?.state==="accepted","/pdf-test"]
  ];
  return pilotPage('<h2>حالة دورة الشراء التجريبية</h2><p dir="auto">'+esc(order.name)+' — '+esc(order.country)+'</p><p dir="ltr" style="overflow-wrap:anywhere">'+esc(ref)+'</p><p>قيمة الطلب التجريبي: '+esc(order.amount_microusd/1000000)+' USDT</p><ul>'+checks.map(([label,ok,href])=>'<li>'+(ok?'✓ ':'○ ')+esc(label)+(ok?'':' — <a href="'+href+'">فتح الاختبار</a>')+'</li>').join("")+'</ul><p>الدفع الحقيقي: مغلق. لا يُحتسب أي إيراد من هذه التجربة.</p><p><a href="/wallet-proof-test">اختبار ربط محفظة منفصلة</a></p>');
 }catch{return ownerFlowForm("تعذر قراءة حالة الطلب. راجع سجل الخادم.",503)}
}


// Read-only receipt binding rehearsal using the persisted, genuinely signed wallet.
// No customer order, payment, page or mail-outbox writes are allowed here.
function receiptBindingForm(message="",status=200){
 return pilotPage('<h2>اختبار ربط التحويل بالمحفظة والطلب</h2><p>يستخدم عنوان المحفظة الذي أثبتت ملكيته فعلياً. الاختبار لا يطلب دفعاً ولا يرسل معاملة ولا يحتسب إيرادات.</p><p>'+esc(message)+'</p><form method="post" action="/receipt-binding-test">'+ownerField+'<label>رقم معاملة عامة للفحص (اختياري، اتركه فارغاً للاختبار الآلي)<input name="txid" dir="ltr" maxlength="64" autocomplete="off"></label><button>فحص الربط الآمن</button></form>',status);
}
async function handleReceiptBindingTest(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return new Response("Use the official domain",{status:403});
 if(request.method==="GET")return receiptBindingForm();
 if(request.method!=="POST")return receiptBindingForm("طريقة غير مسموحة.",405);
 const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
 if(site==="cross-site"||(origin!==url.origin&&!((origin===null||origin==="null")&&site==="same-origin")))return receiptBindingForm("افتح الصفحة مباشرة في المتصفح.",403);
 if(!env.DB||!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24)return receiptBindingForm("إعدادات الاختبار غير مكتملة.",503);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return receiptBindingForm("رمز المالك غير صحيح.",403);
 try{
  const row=await env.DB.prepare("SELECT p.order_ref,p.amount_microusd,w.sender_hex,w.claimed_address,w.verified_at FROM checkout_pilot p JOIN wallet_proof_demo_v2 w ON w.order_ref=p.order_ref WHERE p.id=? AND p.state='verified' AND w.state='verified'").bind(pilotId).first();
  if(!row||row.amount_microusd!==10000000||!/^[0-9a-f]{40}$/.test(row.sender_hex||"")||await base58TronAddress(row.sender_hex)!==row.claimed_address||row.sender_hex===recipientHex||!Number.isSafeInteger(row.verified_at))return receiptBindingForm("لم يوجد ربط فعلي صالح لمحفظة منفصلة.",409);
  // Fixed rehearsal window. It is not a payable invoice and never affects real orders.
  const issuedAt=row.verified_at*1000,expiresAt=issuedAt+3600000;
  const expected={txid:"a".repeat(64),sender:row.sender_hex,amount:row.amount_microusd,issuedAt,expiresAt};
  const topic=a=>"0".repeat(24)+a;
  const log={address:usdtContractHex,topics:[transferTopic,topic(expected.sender),topic(recipientHex)],data:BigInt(expected.amount).toString(16).padStart(64,"0")};
  const good={id:expected.txid,blockNumber:1,blockTimeStamp:issuedAt+1000,receipt:{result:"SUCCESS"},log:[log]};
  const another=expected.sender==="b".repeat(40)?"c".repeat(40):"b".repeat(40);
  const changed=l=>({...good,log:[{...log,...l}]});
  const checks=[
    ["استرجاع المحفظة الموثقة فعلياً من قاعدة البيانات",true],
    ["مطابقة عنوان استقبال المشروع",await base58TronAddress(recipientHex)==="TXbk4xLduGjzcDdqg5iyVkzxrxbbA7hMV1"],
    ["قبول إيصال اصطناعي مطابق للمرسل الحقيقي الموثق",evaluateSolidReceipt(good,expected)==="matched"],
    ["رفض إيصال من محفظة أخرى",evaluateSolidReceipt(changed({topics:[transferTopic,topic(another),topic(recipientHex)]}),expected)==="wrong-sender"],
    ["رفض مبلغ مختلف",evaluateSolidReceipt(changed({data:(10000001n).toString(16).padStart(64,"0")}),expected)==="wrong-amount"],
    ["رفض تحويل يسبق إثبات الملكية",evaluateSolidReceipt({...good,blockTimeStamp:issuedAt-1},expected)==="outside-window"],
    ["رفض تحويل بعد انتهاء نافذة الاختبار",evaluateSolidReceipt({...good,blockTimeStamp:expiresAt+1},expected)==="outside-window"]
  ];
  let txid=(form.get("txid")||"").trim().toLowerCase();
  if(txid&&!hex64(txid))return receiptBindingForm("رقم المعاملة يجب أن يتكون من 64 رمزاً سداسياً.",400);
  // Existing public receipt from the successful prior connectivity rehearsal; not a project payment.
  if(!txid)txid="6d26d4bd1d014c1df3d42f952cfb805d79591f5eada0fb1fb6af59c1c8d54055";
  let live,liveMessage;
  try{
    const info=await fetchSolidReceipt(txid,env);
    const known=info?.id?.toLowerCase()===txid&&Number.isSafeInteger(info.blockNumber)&&info.blockNumber>0;
    live=evaluateSolidReceipt(info,{...expected,txid});
    liveMessage=known?"تمت قراءة إيصال حقيقي مؤكد. نتيجة المطابقة: "+live:"لم يرجع إيصال مؤكد مطابق لرقم المعاملة. نتيجة الفحص: "+live;
    checks.push(["قراءة إيصال حقيقي مؤكد من الشبكة",known]);
    if((form.get("txid")||"").trim()==="")checks.push(["رفض المعاملة العامة السابقة غير المرتبطة بالطلب",known&&live!=="matched"]);
  }catch{liveMessage="تعذر الاتصال بمزود الشبكة. لم يكتمل اختبار القراءة الحية.";checks.push(["قراءة إيصال حقيقي مؤكد من الشبكة",false])}
  const count=checks.filter(x=>x[1]).length;
  return pilotPage('<h2>نتيجة ربط المحفظة بالتحويل: '+count+' / '+checks.length+'</h2><p>الطلب: <span dir="ltr" style="overflow-wrap:anywhere">'+esc(row.order_ref)+'</span></p><p>محفظة المرسل الموثقة: <span dir="ltr" style="overflow-wrap:anywhere">'+esc(row.claimed_address)+'</span></p><ul>'+checks.map(([label,ok])=>'<li>'+(ok?'✓ ':'✗ ')+esc(label)+'</li>').join("")+'</ul><p>'+esc(liveMessage)+'</p><p>لم يتم تسجيل دفعة أو إصدار وثيقة جديدة. الإيصال المطابق أعلاه اصطناعي؛ لا يوجد إثبات دفع فعلي. نافذة الفحص التجريبية ليست فاتورة قابلة للدفع.</p>',count===checks.length?200:502);
 }catch{return receiptBindingForm("تعذر إكمال اختبار الربط. راجع سجل الخادم.",503)}
}


// Commerce state machine rehearsal: separate tables, test-only mode enforced in SQL.
// No real customer data, money, documents or email are written by this route.
async function commerceDemoSchema(db){
 await db.batch([
 db.prepare("CREATE TABLE IF NOT EXISTS commerce_demo_orders (id TEXT PRIMARY KEY, run_id TEXT NOT NULL, sender_hex TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount=10000000), issued_at INTEGER NOT NULL, expires_at INTEGER NOT NULL CHECK(expires_at>issued_at), status TEXT NOT NULL CHECK(status IN ('awaiting_payment','paid','expired')), mode TEXT NOT NULL CHECK(mode='test'))"),
 db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS commerce_demo_active_sender ON commerce_demo_orders(run_id,sender_hex) WHERE status='awaiting_payment'"),
 db.prepare("CREATE TABLE IF NOT EXISTS commerce_demo_payments (txid TEXT PRIMARY KEY, order_id TEXT NOT NULL UNIQUE REFERENCES commerce_demo_orders(id), amount INTEGER NOT NULL CHECK(amount=10000000))"),
 db.prepare("CREATE TABLE IF NOT EXISTS commerce_demo_entitlements (order_id TEXT PRIMARY KEY REFERENCES commerce_demo_orders(id), certificate_id TEXT NOT NULL UNIQUE, delivery_state TEXT NOT NULL CHECK(delivery_state='pending_test'))")
 ]);
}
async function settleCommerceDemo(db,order,receipt){
 const expected={txid:receipt?.id,sender:order.sender_hex,amount:order.amount,issuedAt:order.issued_at,expiresAt:order.expires_at};
 if(evaluateSolidReceipt(receipt,expected)!=="matched")return false;
 const txid=receipt.id.toLowerCase();
 // Guard state and invoice fields inside the atomic batch, not only in application memory.
 const result=await db.batch([
 db.prepare("INSERT OR IGNORE INTO commerce_demo_payments(txid,order_id,amount) SELECT ?,id,amount FROM commerce_demo_orders WHERE id=? AND mode='test' AND status='awaiting_payment' AND sender_hex=? AND amount=? AND issued_at=? AND expires_at=?").bind(txid,order.id,order.sender_hex,order.amount,order.issued_at,order.expires_at),
 db.prepare("UPDATE commerce_demo_orders SET status='paid' WHERE id=? AND mode='test' AND status='awaiting_payment' AND EXISTS (SELECT 1 FROM commerce_demo_payments WHERE txid=? AND order_id=? AND amount=commerce_demo_orders.amount)").bind(order.id,txid,order.id),
 db.prepare("INSERT OR IGNORE INTO commerce_demo_entitlements(order_id,certificate_id,delivery_state) SELECT id,?,'pending_test' FROM commerce_demo_orders WHERE id=? AND mode='test' AND status='paid' AND EXISTS (SELECT 1 FROM commerce_demo_payments WHERE txid=? AND order_id=?)").bind("DEMO-"+order.id,order.id,txid,order.id)
 ]);
 return Number(result[0].meta?.changes)===1&&Number(result[1].meta?.changes)===1&&Number(result[2].meta?.changes)===1;
}
function commerceDemoForm(message="",status=200){
 return pilotPage('<h2>اختبار نظام الطلبات التجارية</h2><p>اختبار معزول لطلبات متعددة وتسوية الدفع وإصدار حق التسليم. لا توجد فواتير قابلة للدفع، ولا يُرسل بريد جديد.</p><p>'+esc(message)+'</p><form method="post" action="/commerce-test">'+ownerField+'<button>اختبار دورة الطلبات</button></form>',status);
}
async function handleCommerceDemo(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return new Response("Use the official domain",{status:403});
 if(request.method==="GET")return commerceDemoForm();
 if(request.method!=="POST")return commerceDemoForm("طريقة غير مسموحة.",405);
 const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
 if(site==="cross-site"||(origin!==url.origin&&!((origin===null||origin==="null")&&site==="same-origin")))return commerceDemoForm("افتح الصفحة مباشرة في المتصفح.",403);
 if(!env.DB||!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24)return commerceDemoForm("إعدادات الاختبار غير مكتملة.",503);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return commerceDemoForm("رمز المالك غير صحيح.",403);
 const db=env.DB,run=crypto.randomUUID();
 let created=false;
 try{
  const wallet=await db.prepare("SELECT w.sender_hex FROM wallet_proof_demo_v2 w JOIN checkout_pilot p ON p.order_ref=w.order_ref WHERE p.id=? AND p.state='verified' AND w.state='verified'").bind(pilotId).first();
  if(!wallet||!/^[0-9a-f]{40}$/.test(wallet.sender_hex))return commerceDemoForm("يجب إتمام إثبات ملكية المحفظة أولاً.",409);
  await commerceDemoSchema(db);created=true;
  const now=Date.now(),sender=wallet.sender_hex,other=sender==="b".repeat(40)?"c".repeat(40):"b".repeat(40);
  const a={id:run+"-1",sender_hex:sender,amount:10000000,issued_at:now-1000,expires_at:now+60000};
  const b={...a,id:run+"-2",sender_hex:other};
  const c={...a,id:run+"-3"};
  const insert=o=>db.prepare("INSERT OR IGNORE INTO commerce_demo_orders(id,run_id,sender_hex,amount,issued_at,expires_at,status,mode) VALUES(?,?,?,?,?,?,'awaiting_payment','test')").bind(o.id,run,o.sender_hex,o.amount,o.issued_at,o.expires_at);
  const starts=await db.batch([insert(a),insert(b),insert(c)]);
  const tx=await hashCode("DEMO:"+run),topic=x=>"0".repeat(24)+x;
  const log={address:usdtContractHex,topics:[transferTopic,topic(sender),topic(recipientHex)],data:(10000000n).toString(16).padStart(64,"0")};
  const receipt={id:tx,blockNumber:1,blockTimeStamp:now,receipt:{result:"SUCCESS"},log:[log]};
  const checks=[
    ["إنشاء طلبين مستقلين",Number(starts[0].meta?.changes)===1&&Number(starts[1].meta?.changes)===1],
    ["منع طلبين متزامنين للمحفظة نفسها داخل التجربة",Number(starts[2].meta?.changes)===0],
    ["رفض الدفع بمبلغ خاطئ",!await settleCommerceDemo(db,a,{...receipt,log:[{...log,data:"0".repeat(64)}]})],
    ["رفض مطالبة طلب بمحفظة مختلفة",!await settleCommerceDemo(db,b,receipt)]
  ];
  const before=await db.prepare("SELECT COUNT(*) AS n FROM commerce_demo_entitlements WHERE order_id IN (?,?)").bind(a.id,b.id).first();
  checks.push(["عدم إصدار حقوق تسليم قبل الدفع المطابق",Number(before.n)===0]);
  const race=await Promise.all([settleCommerceDemo(db,a,receipt),settleCommerceDemo(db,a,receipt)]);
  checks.push(["طلبان متزامنان لتأكيد الدفع: نجاح مرة واحدة فقط",race.filter(Boolean).length===1]);
  const first=await db.prepare("SELECT o.status,p.txid,e.certificate_id FROM commerce_demo_orders o JOIN commerce_demo_payments p ON o.id=p.order_id JOIN commerce_demo_entitlements e ON o.id=e.order_id WHERE o.id=?").bind(a.id).first();
  checks.push(["تسجيل الإيصال وتحديث الحالة وإصدار حق التسليم معاً",first?.status==="paid"&&first.txid===tx&&first.certificate_id==="DEMO-"+a.id]);
  const later=await insert(c).run();
  checks.push(["إتاحة طلب جديد بعد انتهاء الطلب النشط السابق",Number(later.meta?.changes)===1]);
  checks.push(["رفض إعادة استعمال الإيصال نفسه للطلب الجديد",!await settleCommerceDemo(db,c,receipt)]);
  const counts=await db.prepare("SELECT (SELECT COUNT(*) FROM commerce_demo_payments WHERE order_id IN (?,?,?)) AS payments,(SELECT COUNT(*) FROM commerce_demo_entitlements WHERE order_id IN (?,?,?)) AS entitlements").bind(a.id,b.id,c.id,a.id,b.id,c.id).first();
  checks.push(["وجود دفعة اصطناعية واحدة وحق تسليم واحد فقط",Number(counts.payments)===1&&Number(counts.entitlements)===1]);
  await db.batch([
    db.prepare("DELETE FROM commerce_demo_entitlements WHERE order_id IN (SELECT id FROM commerce_demo_orders WHERE run_id=?)").bind(run),
    db.prepare("DELETE FROM commerce_demo_payments WHERE order_id IN (SELECT id FROM commerce_demo_orders WHERE run_id=?)").bind(run),
    db.prepare("DELETE FROM commerce_demo_orders WHERE run_id=?").bind(run)
  ]);created=false;
  const count=checks.filter(x=>x[1]).length;
  return pilotPage('<h2>اختبار دورة الطلبات: '+count+' / '+checks.length+'</h2><ul>'+checks.map(([label,ok])=>'<li>'+(ok?'✓ ':'✗ ')+esc(label)+'</li>').join("")+'</ul><p>تم تنظيف بيانات هذه التجربة. لم يُفتح التسجيل العام، ولم تُنشأ فاتورة حقيقية أو تُسجل إيرادات. هذه البنية التجريبية لا تنفذ التسليم التجاري بعد.</p>',count===checks.length?200:500);
 }catch{
  if(created)try{await db.batch([db.prepare("DELETE FROM commerce_demo_entitlements WHERE order_id IN (SELECT id FROM commerce_demo_orders WHERE run_id=?)").bind(run),db.prepare("DELETE FROM commerce_demo_payments WHERE order_id IN (SELECT id FROM commerce_demo_orders WHERE run_id=?)").bind(run),db.prepare("DELETE FROM commerce_demo_orders WHERE run_id=?").bind(run)])}catch{}
  return commerceDemoForm("تعذر إكمال اختبار الطلبات. راجع سجل الخادم.",503);
 }
}


// Multi-session registration foundation. The public route remains hard-disabled until
// approved purchase/privacy terms, production quotas, payment and fulfillment are ready.
const registrationRoute="/register-pilot";
const registrationCookie="__Host-humanity_registration";
const registrationTTL=900;
const randomHex=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,"0")).join("");
function registrationCode(){
 let n;do{n=crypto.getRandomValues(new Uint32Array(1))[0]}while(n>=4200000000);
 return String(n%100000000).padStart(8,"0");
}
async function registrationDigest(secret,session,code){
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode("registration-v1:"+session+":"+code))),x=>x.toString(16).padStart(2,"0")).join("");
}
function registrationResponse(response,cookie){
 const h=new Headers(response.headers);
 if(cookie)h.append("Set-Cookie",registrationCookie+"="+cookie+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=900");
 return new Response(response.body,{status:response.status,headers:h});
}
function registrationSession(request){
 const m=(request.headers.get("Cookie")||"").match(/(?:^|;\s*)__Host-humanity_registration=([a-f0-9]{64})(?:;|$)/);
 return m?m[1]:null;
}
function registerStartPage(message="",status=200){
 return pilotPage('<h2>تجربة تسجيل المشتري</h2><p>نموذج مستقل لكل جلسة تسجيل، باستخدام بريد المشروع فقط. لا نشر أو شراء. النموذج التجاري العام مغلق.</p><p>'+esc(message)+'</p><form method="post" action="'+registrationRoute+'"><input type="hidden" name="action" value="start">'+ownerField+'<label>الاسم الظاهر في الكتاب<input name="name" maxlength="100" required></label><label>البريد الإلكتروني<input name="email" type="email" dir="ltr" maxlength="254" required></label><label>الدولة<input name="country" maxlength="80" required></label><label>رسالتك إلى البشرية<textarea name="message" rows="5" maxlength="500" required></textarea></label><label><input type="checkbox" name="consent" value="yes" required> أوافق على معالجة بيانات الاختبار فقط. لا أوافق هنا على نشر أو شراء حقيقي.</label>'+checkoutChallenge("registration_start")+'<button>إرسال رمز التحقق إلى البريد</button></form><p><a href="'+registrationRoute+'?step=verify">متابعة جلسة تحقق موجودة</a></p>',status);
}
function registerVerifyPage(message="",status=200){
 return pilotPage('<h2>تأكيد بريد المشتري</h2><p>أدخل رمز البريد المكون من 8 أرقام في المتصفح نفسه. تنتهي الجلسة بعد 15 دقيقة، ويسمح بخمس محاولات فقط.</p><p>'+esc(message)+'</p><form method="post" action="'+registrationRoute+'"><input type="hidden" name="action" value="verify"><label>رمز التحقق<input name="code" inputmode="numeric" pattern="[0-9]{8}" maxlength="8" autocomplete="one-time-code" dir="ltr" required></label>'+checkoutChallenge("registration_verify")+'<button>تأكيد البريد وإنشاء الطلب</button></form><p><a href="'+registrationRoute+'">بدء جلسة جديدة</a></p>',status);
}
async function registrationSchema(db){
 await db.batch([
 db.prepare("CREATE TABLE IF NOT EXISTS registration_demo_sessions (session_hash TEXT PRIMARY KEY, draft_id TEXT NOT NULL UNIQUE, email TEXT NOT NULL, name TEXT NOT NULL, country TEXT NOT NULL, message TEXT NOT NULL, otp_hash TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL CHECK(state IN ('sending','sent','failed','verified')), consent_at INTEGER NOT NULL, verified_at INTEGER)"),
 db.prepare("CREATE INDEX IF NOT EXISTS registration_demo_email_time ON registration_demo_sessions(email,created_at)"),
 db.prepare("CREATE TABLE IF NOT EXISTS registration_demo_drafts (id TEXT PRIMARY KEY,session_hash TEXT NOT NULL UNIQUE REFERENCES registration_demo_sessions(session_hash),email TEXT NOT NULL,name TEXT NOT NULL,country TEXT NOT NULL,message TEXT NOT NULL,email_verified_at INTEGER NOT NULL,consent_at INTEGER NOT NULL,amount_microusd INTEGER NOT NULL CHECK(amount_microusd=10000000),status TEXT NOT NULL CHECK(status='verified_test_draft'))")
 ]);
}
async function registrationDraft(db,sessionHash){
 return db.prepare("SELECT id,name,country,message,amount_microusd FROM registration_demo_drafts WHERE session_hash=?").bind(sessionHash).first();
}
function registrationDone(row){
 return pilotPage('<h2>نجح تسجيل المشتري والتحقق من بريده</h2><p>تم إنشاء مسودة طلب مستقلة لهذه الجلسة.</p><p>رقم الطلب: <span dir="ltr" style="overflow-wrap:anywhere">'+esc(row.id)+'</span></p><p>قيمة الطلب التجريبية: '+esc(row.amount_microusd/1000000)+' USDT</p><article><h2 dir="auto">'+esc(row.name)+'</h2><p dir="auto">'+esc(row.country)+'</p><p dir="auto">'+esc(row.message)+'</p><small>THE BOOK OF HUMANITY · PREVIEW</small></article><p>لا دفع أو نشر أو إيرادات. لم تُكتب هذه المسودة في جدول المبيعات الحقيقي.</p><p><a href="/draft-wallet-pilot?draft='+encodeURIComponent(row.id)+'">متابعة ربط المحفظة لهذا الطلب (اختياري)</a></p><p><a href="/universal-pay-test?draft='+encodeURIComponent(row.id)+'">الدفع من محفظة أو منصة دون توقيع (اختبار)</a></p>');
}
async function handleRegistrationPilot(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return new Response("Use the official domain",{status:403});
 if(request.method==="GET")return url.searchParams.get("step")==="verify"?registerVerifyPage():registerStartPage();
 if(request.method!=="POST")return registerStartPage("طريقة غير مسموحة.",405);
 const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
 if(site==="cross-site"||(origin!==url.origin&&!((origin===null||origin==="null")&&site==="same-origin")))return registerStartPage("افتح الصفحة مباشرة في المتصفح.",403);
 if(!env.DB||!env.RESEND_API_KEY||!env.MAIL_TEST_TO||!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24||!env.TURNSTILE_SECRET_KEY)return registerStartPage("إعدادات الاختبار غير مكتملة.",503);
 const form=await smallForm(request);
 if(!form)return registerStartPage("طلب غير صالح.",400);
 const action=form.get("action"),now=Math.floor(Date.now()/1000),db=env.DB;
 if(!["start","verify"].includes(action))return registerStartPage("طلب غير صالح.",400);
 if(action==="start"){
  const token=form.get("token")||"";
  if(token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return registerStartPage("رمز المالك غير صحيح.",403);
 }else if(!registrationSession(request))return registerStartPage("جلسة المتصفح غير موجودة؛ ابدأ تسجيلًا جديدًا.",403);
 const protection=await verifyTurnstile(request,env,form.get("cf-turnstile-response")||"",action==="start"?"registration_start":"registration_verify");
 if(!protection.ok)return action==="start"?registerStartPage("أعد التحقق الأمني.",403):registerVerifyPage("أعد التحقق الأمني.",403);
 try{
  await registrationSchema(db);
  if(action==="start"){
   const name=(form.get("name")||"").trim(),email=(form.get("email")||"").trim().toLowerCase(),country=(form.get("country")||"").trim(),message=(form.get("message")||"").trim();
   if(!name||name.length>100||!country||country.length>80||!message||message.length>500||email!==env.MAIL_TEST_TO.trim().toLowerCase()||form.get("consent")!=="yes")return registerStartPage("تحقق من الحقول واستخدم بريد المشروع ووافق على التجربة.",400);
   const session=randomHex(32),sessionHash=await hashCode(session),code=registrationCode(),digest=await registrationDigest(env.MAIL_TEST_TOKEN,sessionHash,code),draft=crypto.randomUUID();
   // An atomic quota check prevents concurrent starts from bypassing the pilot email limit.
   const claim=await db.prepare("INSERT INTO registration_demo_sessions(session_hash,draft_id,email,name,country,message,otp_hash,created_at,expires_at,state,consent_at) SELECT ?,?,?,?,?,?,?,?,?,'sending',? WHERE (SELECT COUNT(*) FROM registration_demo_sessions WHERE email=? AND created_at>=?)<3").bind(sessionHash,draft,email,name,country,message,digest,now,now+registrationTTL,now,email,now-900).run();
   if(Number(claim.meta?.changes)!==1)return registerStartPage("بلغت حد إرسال رموز الاختبار. استخدم الجلسة السابقة إن كانت متاحة.",429);
   let sent=false;
   try{const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"humanity-registration-demo-"+draft},body:JSON.stringify({from:sender,to:[env.MAIL_TEST_TO],subject:"The Book of Humanity - Registration code",text:"Your private registration test code: "+code+"\nExpires in 15 minutes. Enter it in the same browser. No purchase or payment."}),signal:AbortSignal.timeout(10000)});sent=response.ok}catch{}
   await db.prepare("UPDATE registration_demo_sessions SET state=? WHERE session_hash=? AND state='sending'").bind(sent?"sent":"failed",sessionHash).run();
   if(!sent)return registerStartPage("لم يتأكد قبول إرسال الرمز؛ راجع البريد أو سجل Resend.",502);
   return registrationResponse(registerVerifyPage("تم قبول إرسال رمز التحقق."),session);
  }
  const raw=registrationSession(request),sessionHash=await hashCode(raw),code=(form.get("code")||"").trim();
  if(!/^[0-9]{8}$/.test(code))return registerVerifyPage("أدخل ثمانية أرقام.",400);
  const existing=await registrationDraft(db,sessionHash);
  if(existing)return registrationDone(existing);
  const digest=await registrationDigest(env.MAIL_TEST_TOKEN,sessionHash,code);
  // The correct OTP changes state and creates exactly one draft in an atomic D1 batch.
  // An incorrect OTP consumes one attempt; a verified session cannot be re-used to create a new order.
  await db.batch([
   db.prepare("UPDATE registration_demo_sessions SET attempts=attempts+1,state=CASE WHEN otp_hash=? THEN 'verified' ELSE state END,verified_at=CASE WHEN otp_hash=? THEN ? ELSE verified_at END WHERE session_hash=? AND state='sent' AND expires_at>=? AND attempts<5").bind(digest,digest,now,sessionHash,now),
   db.prepare("INSERT OR IGNORE INTO registration_demo_drafts(id,session_hash,email,name,country,message,email_verified_at,consent_at,amount_microusd,status) SELECT draft_id,session_hash,email,name,country,message,verified_at,consent_at,10000000,'verified_test_draft' FROM registration_demo_sessions WHERE session_hash=? AND state='verified' AND otp_hash=?").bind(sessionHash,digest)
  ]);
  const row=await registrationDraft(db,sessionHash);
  if(row)return registrationDone(row);
  return registerVerifyPage("الرمز غير صحيح، أو انتهت صلاحية الجلسة، أو نفدت المحاولات.",403);
 }catch{return action==="start"?registerStartPage("تعذر بدء التسجيل. راجع سجل الخادم.",503):registerVerifyPage("تعذر تأكيد التسجيل. راجع سجل الخادم.",503)}
}


// Integrated, owner-gated registration-to-wallet-to-invoice pilot.
// Never accepts funds, never writes to production sales tables.
const draftWalletRoute="/draft-wallet-pilot";
const uuidFormat=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function draftWalletStart(id="",message="",status=200){
 return pilotPage('<h2>متابعة طلب المشتري الجديد</h2><p>تجربة خاصة بالمالك. لا ترسل أموالاً. يمكنك فتح هذا الرابط في متصفح TronLink على الهاتف الآخر.</p><p>'+esc(message)+'</p><form method="post" action="'+draftWalletRoute+'"><input type="hidden" name="action" value="challenge">'+ownerField+'<label>رقم مسودة الطلب<input name="draft" value="'+esc(uuidFormat.test(id)?id:"")+'" dir="ltr" maxlength="36" required></label><p><button type="button" id="connect-wallet">ربط محفظة TronLink</button></p><p id="wallet-status" role="status"></p><label>عنوان محفظة الاختبار<input name="walletAddress" id="wallet-address" dir="ltr" maxlength="34" required></label><button>إنشاء رسالة إثبات الملكية لهذا الطلب</button></form><script src="/wallet-pilot.js" defer></script>',status);
}
function draftWalletSign(row,message="",status=200){
 return pilotPage('<h2>إثبات ملكية المحفظة للطلب الجديد</h2><p>وقّع رسالة نصية فقط. لا توقّع معاملة أو إذن إنفاق.</p><textarea id="wallet-message" readonly rows="10" dir="ltr">'+esc(row.message)+'</textarea><p>'+esc(message)+'</p><form method="post" action="'+draftWalletRoute+'"><input type="hidden" name="action" value="verify"><input type="hidden" name="draft" value="'+esc(row.draft_id)+'"><input type="hidden" name="nonce" value="'+esc(row.nonce)+'">'+ownerField+'<button type="button" id="sign-wallet">توقيع رسالة إثبات الملكية بالمحفظة</button><p id="wallet-status" role="status"></p><label>التوقيع العام الناتج<textarea id="wallet-signature" name="signature" dir="ltr" rows="3" maxlength="132" required></textarea></label><button>تأكيد التوقيع وإنشاء الفاتورة التجريبية</button></form><script src="/wallet-pilot.js" defer></script>',status);
}
async function draftWalletSchema(db){
 await db.batch([
 db.prepare("CREATE TABLE IF NOT EXISTS registration_demo_wallets (draft_id TEXT PRIMARY KEY REFERENCES registration_demo_drafts(id),claimed_address TEXT NOT NULL,nonce TEXT NOT NULL UNIQUE,message TEXT NOT NULL,expires_at INTEGER NOT NULL,state TEXT NOT NULL CHECK(state IN ('pending','verified')),sender_hex TEXT,verified_at INTEGER)"),
 db.prepare("CREATE TABLE IF NOT EXISTS registration_demo_invoices (id TEXT PRIMARY KEY,draft_id TEXT NOT NULL UNIQUE REFERENCES registration_demo_drafts(id),sender_hex TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount=10000000),issued_at INTEGER NOT NULL,expires_at INTEGER NOT NULL CHECK(expires_at>issued_at),mode TEXT NOT NULL CHECK(mode='test'),status TEXT NOT NULL CHECK(status='not_payable'))")
 ]);
}
function draftInvoiceDone(draft,invoice){
 return pilotPage('<h2>تم ربط المحفظة وإصدار فاتورة تجريبية مستقلة</h2><article><small>NOT PAYABLE · TEST ONLY</small><p>رقم الطلب: <span dir="ltr">'+esc(draft.id)+'</span></p><p>رقم الفاتورة: <span dir="ltr">'+esc(invoice.id)+'</span></p><p>اسم المشارك: <span dir="auto">'+esc(draft.name)+'</span></p><p>القيمة التجريبية: '+esc(invoice.amount/1000000)+' USDT</p><p>الحالة: غير قابلة للدفع</p></article><p>تم توثيق المحفظة لهذا الطلب نفسه. لا يوجد عنوان دفع أو QR في هذه الفاتورة. لا ترسل أي أموال. لم يتم إنشاء أي مبيعات أو وثائق نهائية.</p>');
}
async function handleDraftWallet(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return new Response("Use the official domain",{status:403});
 if(request.method==="GET")return draftWalletStart(url.searchParams.get("draft")||"");
 if(request.method!=="POST")return draftWalletStart("","طريقة غير مسموحة.",405);
 const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
 if(site==="cross-site"||(origin!==url.origin&&!((origin===null||origin==="null")&&site==="same-origin")))return draftWalletStart("","افتح الصفحة مباشرة في المتصفح.",403);
 if(!env.DB||!env.MAIL_TEST_TOKEN||!env.MAIL_TEST_TO||env.MAIL_TEST_TOKEN.length<24)return draftWalletStart("","إعدادات الاختبار غير مكتملة.",503);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return draftWalletStart("","رمز المالك غير صحيح.",403);
 const id=(form.get("draft")||"").trim().toLowerCase(),action=form.get("action"),db=env.DB,now=Math.floor(Date.now()/1000);
 if(!uuidFormat.test(id)||!["challenge","verify"].includes(action))return draftWalletStart(id,"الطلب غير صالح.",400);
 try{
  const draft=await db.prepare("SELECT id,name,email,amount_microusd FROM registration_demo_drafts WHERE id=? AND status='verified_test_draft'").bind(id).first();
  if(!draft||draft.email!==env.MAIL_TEST_TO.trim().toLowerCase()||draft.amount_microusd!==10000000)return draftWalletStart(id,"لم توجد مسودة اختبار موثقة ومطابقة.",404);
  await draftWalletSchema(db);
  const existing=await db.prepare("SELECT * FROM registration_demo_invoices WHERE draft_id=?").bind(id).first();
  if(existing)return draftInvoiceDone(draft,existing);
  if(action==="challenge"){
   const address=(form.get("walletAddress")||"").trim();
   if(!await validClaimedTronAddress(address)||address===await base58TronAddress(recipientHex))return draftWalletStart(id,"استخدم عنوان محفظة اختبار منفصلة وصحيحة.",400);
   const nonce=crypto.randomUUID(),expires=now+600,message=walletChallengeMessage(id,nonce,expires,address);
   await db.prepare("INSERT INTO registration_demo_wallets(draft_id,claimed_address,nonce,message,expires_at,state) VALUES(?,?,?,?,?,'pending') ON CONFLICT(draft_id) DO UPDATE SET claimed_address=excluded.claimed_address,nonce=excluded.nonce,message=excluded.message,expires_at=excluded.expires_at WHERE registration_demo_wallets.state='pending'").bind(id,address,nonce,message,expires).run();
   const row=await db.prepare("SELECT * FROM registration_demo_wallets WHERE draft_id=?").bind(id).first();
   if(row?.state!=="pending"||row.nonce!==nonce)return draftWalletStart(id,"تغيرت حالة الطلب. أعد فتح الصفحة.",409);
   return draftWalletSign(row);
  }
  const row=await db.prepare("SELECT * FROM registration_demo_wallets WHERE draft_id=?").bind(id).first();
  if(!row||row.state!=="pending"||row.expires_at<now||row.nonce!==form.get("nonce"))return draftWalletStart(id,"انتهت صلاحية الرسالة أو تغيرت. أنشئ رسالة جديدة.",409);
  const actual=recoverTronSender(row.message,(form.get("signature")||"").trim());
  if(!actual||actual===recipientHex||await base58TronAddress(actual)!==row.claimed_address)return draftWalletSign(row,"التوقيع غير صالح أو لا يطابق المحفظة.",403);
  const invoiceId=crypto.randomUUID(),issued=Date.now();
  await db.batch([
   db.prepare("UPDATE registration_demo_wallets SET state='verified',sender_hex=?,verified_at=? WHERE draft_id=? AND state='pending' AND nonce=? AND expires_at>=?").bind(actual,now,id,row.nonce,now),
   db.prepare("INSERT OR IGNORE INTO registration_demo_invoices(id,draft_id,sender_hex,amount,issued_at,expires_at,mode,status) SELECT ?,w.draft_id,w.sender_hex,d.amount_microusd,?,?,'test','not_payable' FROM registration_demo_wallets w JOIN registration_demo_drafts d ON d.id=w.draft_id WHERE w.draft_id=? AND w.state='verified' AND w.nonce=? AND w.sender_hex=? AND d.status='verified_test_draft'").bind(invoiceId,issued,issued+3600000,id,row.nonce,actual)
  ]);
  const invoice=await db.prepare("SELECT * FROM registration_demo_invoices WHERE draft_id=?").bind(id).first();
  if(!invoice||invoice.sender_hex!==actual)return draftWalletStart(id,"لم يكتمل إنشاء الفاتورة. أعد فتح الصفحة.",409);
  return draftInvoiceDone(draft,invoice);
 }catch{return draftWalletStart(id,"تعذر إكمال ربط الطلب. راجع سجل الخادم.",503)}
}


// Universal transfer pilot: no wallet signature, no real payment address displayed,
// never creates production payments. Each pilot amount is permanently reserved.
function universalMatch(info,invoice,txid){
 if(!hex64(txid)||!Number.isSafeInteger(invoice.amount)||invoice.amount<9900100||invoice.amount>10000000||invoice.amount%100!==0)return {status:"invalid-invoice"};
 if(!info||info.id?.toLowerCase()!==txid.toLowerCase()||!Number.isSafeInteger(info.blockNumber)||info.blockNumber<=0)return {status:"not-confirmed"};
 if(info.result==="FAILED"||info.receipt?.result!=="SUCCESS")return {status:"execution-failed"};
 if(!Number.isSafeInteger(info.blockTimeStamp)||info.blockTimeStamp<invoice.issued_at||info.blockTimeStamp>invoice.expires_at)return {status:"outside-window"};
 if(!Array.isArray(info.log))return {status:"no-transfer"};
 const matches=[];
 for(let i=0;i<info.log.length;i++){
  const l=info.log[i];
  if(typeof l?.address!=="string"||l.address.toLowerCase()!==usdtContractHex||!Array.isArray(l.topics)||typeof l.topics[0]!=="string"||l.topics[0].toLowerCase()!==transferTopic)continue;
  if(l.topics.length!==3||!hex64(l.topics[1])||!hex64(l.topics[2])||!hex64(l.data)||!/^0{24}/.test(l.topics[1])||!/^0{24}/.test(l.topics[2]))return {status:"malformed-transfer"};
  if(l.topics[2].slice(24).toLowerCase()!==recipientHex)continue;
  if(BigInt("0x"+l.data)===BigInt(invoice.amount))matches.push(i);
 }
 if(matches.length!==1)return {status:matches.length>1?"ambiguous":"no-exact-transfer"};
 return {status:"matched",event_id:txid.toLowerCase()+":"+matches[0]};
}
function universalForm(id="",message="",status=200){
 return pilotPage('<h2>اختبار الدفع من أي منصة متوافقة</h2><p>لا يلزم ربط محفظة أو توقيع. اختبار معزول فقط؛ لا ترسل أموالاً.</p><p>'+esc(message)+'</p><form method="post" action="/universal-pay-test">'+ownerField+'<label>رقم الطلب التجريبي<input name="draft" dir="ltr" value="'+esc(uuidFormat.test(id)?id:"")+'" maxlength="36" required></label><button>إنشاء فاتورة تجريبية واختبار المطابقة</button></form>',status);
}
async function universalSchema(db){
 await db.batch([
 db.prepare("CREATE TABLE IF NOT EXISTS universal_demo_invoices (id TEXT PRIMARY KEY,draft_id TEXT NOT NULL UNIQUE REFERENCES registration_demo_drafts(id),amount INTEGER NOT NULL UNIQUE CHECK(amount BETWEEN 9900100 AND 10000000 AND amount%100=0),issued_at INTEGER NOT NULL,expires_at INTEGER NOT NULL CHECK(expires_at>issued_at),mode TEXT NOT NULL CHECK(mode='test'),status TEXT NOT NULL CHECK(status='not_payable'))"),
 db.prepare("CREATE TABLE IF NOT EXISTS universal_demo_claims (event_id TEXT PRIMARY KEY,invoice_id TEXT NOT NULL UNIQUE,run_id TEXT NOT NULL)")
 ]);
}
async function handleUniversalPay(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return new Response("Use the official domain",{status:403});
 if(request.method==="GET")return universalForm(url.searchParams.get("draft")||"");
 if(request.method!=="POST")return universalForm("","طريقة غير مسموحة.",405);
 const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
 if(site==="cross-site"||(origin!==url.origin&&!((origin===null||origin==="null")&&site==="same-origin")))return universalForm("","افتح الصفحة مباشرة في المتصفح.",403);
 if(!env.DB||!env.MAIL_TEST_TOKEN||!env.MAIL_TEST_TO||env.MAIL_TEST_TOKEN.length<24)return universalForm("","إعدادات الاختبار غير مكتملة.",503);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return universalForm("","رمز المالك غير صحيح.",403);
 const id=(form.get("draft")||"").trim().toLowerCase(),db=env.DB,run=crypto.randomUUID();
 if(!uuidFormat.test(id))return universalForm("","رقم الطلب غير صالح.",400);
 try{
  const draft=await db.prepare("SELECT id,email,amount_microusd FROM registration_demo_drafts WHERE id=? AND status='verified_test_draft'").bind(id).first();
  if(!draft||draft.email!==env.MAIL_TEST_TO.trim().toLowerCase()||draft.amount_microusd!==10000000)return universalForm(id,"لا يوجد طلب اختبار موثق.",404);
  await universalSchema(db);
  const now=Date.now();
  // Single SQL statement: no amount ever reused, even for expired test invoices.
  // Discounted amount is a rehearsal only, not an approved commercial price.
  await db.prepare("WITH RECURSIVE amounts(n) AS (SELECT 9900100 UNION ALL SELECT n+100 FROM amounts WHERE n<10000000) INSERT OR IGNORE INTO universal_demo_invoices(id,draft_id,amount,issued_at,expires_at,mode,status) SELECT ?,?,n,?,?,'test','not_payable' FROM amounts WHERE NOT EXISTS(SELECT 1 FROM universal_demo_invoices WHERE amount=n) ORDER BY random() LIMIT 1").bind(crypto.randomUUID(),id,now,now+3600000).run();
  const invoice=await db.prepare("SELECT * FROM universal_demo_invoices WHERE draft_id=?").bind(id).first();
  if(!invoice)return universalForm(id,"نفدت مبالغ الفواتير التجريبية. يلزم نظام عناوين مستقلة للتوسع.",409);
  const topic=x=>"0".repeat(24)+x,tx=await hashCode("UNIVERSAL-DEMO:"+run);
  const transfer=(from,to,amount)=>({address:usdtContractHex,topics:[transferTopic,topic(from),topic(to)],data:BigInt(amount).toString(16).padStart(64,"0")});
  const a="b".repeat(40),b="c".repeat(40),log=transfer(a,recipientHex,invoice.amount);
  const receipt={id:tx,blockNumber:1,blockTimeStamp:invoice.issued_at+1000,receipt:{result:"SUCCESS"},log:[log]};
  const check=r=>universalMatch(r,invoice,tx);
  const otherAmount=invoice.amount===10000000?invoice.amount-100:invoice.amount+100;
  const otherInvoice={...invoice,amount:otherAmount};
  const batch={...receipt,log:[log,transfer(b,recipientHex,otherAmount)]};
  const first=check(batch),second=universalMatch(batch,otherInvoice,tx);
  const checks=[
   ["فاتورة مستقلة دون طلب توقيع أو عنوان المرسل",invoice.mode==="test"&&invoice.status==="not_payable"],
   ["قبول تحويل مطابق من محفظة عادية",check(receipt).status==="matched"],
   ["قبول تحويل مطابق من عنوان منصة مختلف",check({...receipt,log:[transfer(b,recipientHex,invoice.amount)]}).status==="matched"],
   ["رفض المبلغ الصافي الناقص بعد الرسوم",check({...receipt,log:[transfer(a,recipientHex,invoice.amount-100)]}).status==="no-exact-transfer"],
   ["رفض تحويل لمستلم آخر",check({...receipt,log:[transfer(a,b,invoice.amount)]}).status==="no-exact-transfer"],
   ["رفض عقد عملة آخر",check({...receipt,log:[{...log,address:b}]}).status==="no-exact-transfer"],
   ["رفض المعاملة غير المؤكدة",check({...receipt,blockNumber:0}).status==="not-confirmed"],
   ["رفض المعاملة المتأخرة",check({...receipt,blockTimeStamp:invoice.expires_at+1}).status==="outside-window"],
   ["تمييز تحويلين مختلفين داخل معاملة منصة مجمعة",first.status==="matched"&&second.status==="matched"&&first.event_id!==second.event_id],
   ["إيقاف المطابقة عند تكرار المبلغ نفسه داخل المعاملة",check({...receipt,log:[log,log]}).status==="ambiguous"]
  ];
  const event=tx+":0",otherEvent=tx+":1",i1=run+"-1",i2=run+"-2";
  const claim=(e,i)=>db.prepare("INSERT OR IGNORE INTO universal_demo_claims(event_id,invoice_id,run_id) VALUES(?,?,?)").bind(e,i,run).run();
  const attempts=await Promise.all([claim(event,i1),claim(event,i2)]);
  checks.push(["منع احتساب سجل تحويل واحد لطلبين متزامنين",attempts.filter(r=>Number(r.meta?.changes)===1).length===1]);
  const winner=await db.prepare("SELECT invoice_id FROM universal_demo_claims WHERE event_id=?").bind(event).first();
  const repeat=await claim(otherEvent,winner?.invoice_id||i1);
  checks.push(["منع إسناد دفعتين للفاتورة نفسها",Number(repeat.meta?.changes)===0]);
  await db.prepare("DELETE FROM universal_demo_claims WHERE run_id=?").bind(run).run();
  const count=checks.filter(x=>x[1]).length;
  return pilotPage('<h2>اختبار الدفع متعدد المحافظ: '+count+' / '+checks.length+'</h2><article><small>TEST ONLY · NOT PAYABLE</small><p>رقم الفاتورة: <span dir="ltr" style="overflow-wrap:anywhere">'+esc(invoice.id)+'</span></p><p>القيمة الاسمية: 10 USDT</p><p>المبلغ المميز التجريبي: '+(invoice.amount/1000000).toFixed(4)+' USDT</p><p>الشبكة: TRON / TRC20</p><p>لا يلزم توقيع.</p></article><ul>'+checks.map(([label,ok])=>'<li>'+(ok?'✓ ':'✗ ')+esc(label)+'</li>').join("")+'</ul><p>هذه محاكاة لا تستخدم عناوين دفع فعلية. تخصيص الكسور محدود إلى 1000 فاتورة دون إعادة استعمالها، ولا يدعم المنصات التي لا تقبل الدقة المطلوبة. يحتاج التوسع إلى عناوين مستقلة أو بنية دفع بديلة. الرسوم والدفعات المتأخرة والناقصة تحتاج مراجعة، ولم يُسجل أي إيراد.</p>',count===checks.length?200:500);
 }catch{try{await db.prepare("DELETE FROM universal_demo_claims WHERE run_id=?").bind(run).run()}catch{}return universalForm(id,"تعذر إكمال اختبار الدفع متعدد المحافظ. راجع سجل الخادم.",503)}
}


// Dedicated-address settlement rehearsal. All addresses and receipts are synthetic.
// Tables are separate from production. No real deposit address, signer or transfer is exposed.
async function dedicatedDemoSchema(db){
 await db.batch([
  db.prepare("CREATE TABLE IF NOT EXISTS dedicated_demo_invoices (id TEXT PRIMARY KEY,run_id TEXT NOT NULL,draft_ref TEXT NOT NULL,destination_hex TEXT NOT NULL UNIQUE,amount_microusd INTEGER NOT NULL CHECK(amount_microusd=10000000),issued_at INTEGER NOT NULL,expires_at INTEGER NOT NULL CHECK(expires_at>issued_at),status TEXT NOT NULL CHECK(status IN ('unpaid','partial','paid','review')),received INTEGER NOT NULL DEFAULT 0,mode TEXT NOT NULL CHECK(mode='test'),UNIQUE(run_id,draft_ref),UNIQUE(id,destination_hex))"),
  db.prepare("CREATE TABLE IF NOT EXISTS dedicated_demo_events (event_id TEXT PRIMARY KEY,invoice_id TEXT NOT NULL,destination_hex TEXT NOT NULL,txid TEXT NOT NULL,log_index INTEGER NOT NULL,amount INTEGER NOT NULL CHECK(amount>0 AND amount<=1000000000000),block_time INTEGER NOT NULL,UNIQUE(txid,log_index),FOREIGN KEY(invoice_id,destination_hex) REFERENCES dedicated_demo_invoices(id,destination_hex))"),
  db.prepare("CREATE INDEX IF NOT EXISTS dedicated_demo_event_invoice ON dedicated_demo_events(invoice_id)"),
  db.prepare("CREATE TABLE IF NOT EXISTS dedicated_demo_entitlements (invoice_id TEXT PRIMARY KEY REFERENCES dedicated_demo_invoices(id),delivery_state TEXT NOT NULL CHECK(delivery_state='pending_test'),certificate_ref TEXT NOT NULL UNIQUE)")
 ]);
}
async function applyDedicatedDemo(db,invoice,receipt,txid){
 const match=matchDedicatedReceipt(receipt,invoice,txid);
 if(!["exact","partial","early-review","late-review","excess-review"].includes(match.status)||!match.events.length||match.events.length>20||match.events.some(e=>e.amount_microusd>1000000000000))return {applied:false,reason:match.status};
 // Atomic event ingestion and recomputation. A repeated transaction cannot increase the total.
 const statements=match.events.map(e=>db.prepare("INSERT OR IGNORE INTO dedicated_demo_events(event_id,invoice_id,destination_hex,txid,log_index,amount,block_time) SELECT ?,id,destination_hex,?,?,?,? FROM dedicated_demo_invoices WHERE id=? AND destination_hex=? AND mode='test' AND issued_at=? AND expires_at=?").bind(e.event_id,e.txid,e.log_index,e.amount_microusd,e.block_time,invoice.id,e.destination_hex,invoice.issued_at,invoice.expires_at));
 statements.push(
  db.prepare("UPDATE dedicated_demo_invoices SET received=COALESCE((SELECT SUM(amount) FROM dedicated_demo_events WHERE invoice_id=dedicated_demo_invoices.id),0) WHERE id=? AND mode='test'").bind(invoice.id),
  db.prepare("UPDATE dedicated_demo_invoices SET status=CASE WHEN EXISTS(SELECT 1 FROM dedicated_demo_events WHERE invoice_id=dedicated_demo_invoices.id AND (block_time<issued_at OR block_time>expires_at)) OR received>amount_microusd THEN 'review' WHEN received=amount_microusd THEN 'paid' WHEN received>0 THEN 'partial' ELSE 'unpaid' END WHERE id=? AND mode='test'").bind(invoice.id),
  db.prepare("INSERT OR IGNORE INTO dedicated_demo_entitlements(invoice_id,delivery_state,certificate_ref) SELECT id,'pending_test',? FROM dedicated_demo_invoices WHERE id=? AND mode='test' AND status='paid'").bind("TEST-"+invoice.id,invoice.id)
 );
 await db.batch(statements);
 const row=await db.prepare("SELECT status,received FROM dedicated_demo_invoices WHERE id=? AND mode='test'").bind(invoice.id).first();
 return {applied:true,...row};
}
function dedicatedDemoForm(id="",message="",status=200){
 return pilotPage('<h2>اختبار الفواتير بعناوين مستقلة</h2><p>السعر ثابت 10 USDT. لا يلزم توقيع ولا عنوان للمرسل. جميع العناوين والإيصالات في هذا الاختبار اصطناعية وغير قابلة للدفع.</p><p>'+esc(message)+'</p><form method="post" action="/dedicated-pay-test">'+ownerField+'<label>رقم الطلب التجريبي<input name="draft" dir="ltr" value="'+esc(uuidFormat.test(id)?id:"")+'" maxlength="36" required></label><button>اختبار الفواتير والتسوية الآلية</button></form>',status);
}
async function handleDedicatedDemo(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return new Response("Use the official domain",{status:403});
 if(request.method==="GET")return dedicatedDemoForm(url.searchParams.get("draft")||"");
 if(request.method!=="POST")return dedicatedDemoForm("","طريقة غير مسموحة.",405);
 const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
 if(site==="cross-site"||(origin!==url.origin&&!((origin===null||origin==="null")&&site==="same-origin")))return dedicatedDemoForm("","افتح الصفحة مباشرة في المتصفح.",403);
 if(!env.DB||!env.MAIL_TEST_TOKEN||!env.MAIL_TEST_TO||env.MAIL_TEST_TOKEN.length<24)return dedicatedDemoForm("","إعدادات الاختبار غير مكتملة.",503);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return dedicatedDemoForm("","رمز المالك غير صحيح.",403);
 const id=(form.get("draft")||"").trim().toLowerCase(),db=env.DB,run=crypto.randomUUID();
 if(!uuidFormat.test(id))return dedicatedDemoForm("","رقم الطلب غير صالح.",400);
 let created=false;
 async function cleanup(){
  await db.batch([
   db.prepare("DELETE FROM dedicated_demo_entitlements WHERE invoice_id IN (SELECT id FROM dedicated_demo_invoices WHERE run_id=?)").bind(run),
   db.prepare("DELETE FROM dedicated_demo_events WHERE invoice_id IN (SELECT id FROM dedicated_demo_invoices WHERE run_id=?)").bind(run),
   db.prepare("DELETE FROM dedicated_demo_invoices WHERE run_id=?").bind(run)
  ]);
 }
 try{
  const draft=await db.prepare("SELECT id,email FROM registration_demo_drafts WHERE id=? AND status='verified_test_draft'").bind(id).first();
  if(!draft||draft.email!==env.MAIL_TEST_TO.trim().toLowerCase())return dedicatedDemoForm(id,"لا يوجد طلب تجريبي موثق.",404);
  await dedicatedDemoSchema(db);created=true;
  const now=Date.now();
  // Hash fixtures are NOT wallets. Never render or use as actual deposit addresses.
  const make=async n=>({id:run+"-"+n,draft_ref:n===1?id:run+"-fixture-"+n,destination_hex:(await hashCode("SYNTHETIC-ONLY:"+run+":"+n)).slice(0,40),amount_microusd:10000000,issued_at:now-1000,expires_at:now+3600000});
  const [a,b,c,d]=await Promise.all([1,2,3,4].map(make));
  const insert=o=>db.prepare("INSERT OR IGNORE INTO dedicated_demo_invoices(id,run_id,draft_ref,destination_hex,amount_microusd,issued_at,expires_at,status,mode) VALUES(?,?,?,?,?,?,?,'unpaid','test')").bind(o.id,run,o.draft_ref,o.destination_hex,o.amount_microusd,o.issued_at,o.expires_at);
  const starts=await db.batch([insert(a),insert(b),insert(c),insert(d),insert({...b,id:run+"-duplicate-address",draft_ref:run+"-duplicate-address",destination_hex:a.destination_hex}),insert({...a,id:run+"-duplicate-draft",destination_hex:randomHex(20)})]);
  const topic=x=>"0".repeat(24)+x;
  const log=(from,to,amount)=>({address:usdtContractHex,topics:[transferTopic,topic(from),topic(to)],data:BigInt(amount).toString(16).padStart(64,"0")});
  const receipt=async(n,logs,time=now)=>({id:await hashCode("SYNTHETIC-RECEIPT:"+run+":"+n),blockNumber:1,blockTimeStamp:time,receipt:{result:"SUCCESS"},log:logs});
  const p=await receipt(1,[log("b".repeat(40),a.destination_hex,4000000)]),q=await receipt(2,[log("c".repeat(40),a.destination_hex,6000000),log("c".repeat(40),b.destination_hex,10000000)]);
  const checks=[
   ["إنشاء أربع فواتير مستقلة بالسعر نفسه دون توقيع",starts.slice(0,4).every(x=>Number(x.meta?.changes)===1)],
   ["منع تكرار عنوان الاستقبال",Number(starts[4].meta?.changes)===0],
   ["منع فاتورتين للطلب نفسه داخل الاختبار",Number(starts[5].meta?.changes)===0],
   ["رفض إيصال عنوان مختلف",!(await applyDedicatedDemo(db,b,p,p.id)).applied]
  ];
  const partial=await applyDedicatedDemo(db,a,p,p.id);
  checks.push(["تسجيل دفعة جزئية 4 USDT دون اعتبارها مدفوعة",partial.status==="partial"&&partial.received===4000000]);
  const noRight=await db.prepare("SELECT COUNT(*) AS n FROM dedicated_demo_entitlements WHERE invoice_id=?").bind(a.id).first();
  checks.push(["عدم منح حق التسليم قبل اكتمال الدفع",Number(noRight.n)===0]);
  const repeated=await applyDedicatedDemo(db,a,p,p.id);
  checks.push(["رفض زيادة الرصيد عند إعادة الإيصال نفسه",repeated.received===4000000]);
  const race=await Promise.all([applyDedicatedDemo(db,a,q,q.id),applyDedicatedDemo(db,a,q,q.id),applyDedicatedDemo(db,b,q,q.id)]);
  const results=await db.prepare("SELECT id,status,received FROM dedicated_demo_invoices WHERE id IN (?,?)").bind(a.id,b.id).all();
  checks.push(["قبول تكملة المبلغ من مرسل مختلف",results.results.some(x=>x.id===a.id&&x.status==="paid"&&x.received===10000000)]);
  checks.push(["معاملة منصة مجمعة تسدد فاتورتين مستقلتين",results.results.some(x=>x.id===b.id&&x.status==="paid"&&x.received===10000000)]);
  const rights=await db.prepare("SELECT COUNT(*) AS n FROM dedicated_demo_entitlements WHERE invoice_id IN (?,?)").bind(a.id,b.id).first();
  checks.push(["تسوية متزامنة دون تكرار حقوق التسليم",race.every(x=>x.applied)&&Number(rights.n)===2]);
  const late=await receipt(3,[log("b".repeat(40),c.destination_hex,10000000)],c.expires_at+1);
  const excess=await receipt(4,[log("b".repeat(40),d.destination_hex,11000000)]);
  const [l,e]=await Promise.all([applyDedicatedDemo(db,c,late,late.id),applyDedicatedDemo(db,d,excess,excess.id)]);
  checks.push(["حفظ دفعة متأخرة للمراجعة دون فقدها",l.status==="review"&&l.received===10000000]);
  checks.push(["حفظ دفعة زائدة للمراجعة دون فقدها",e.status==="review"&&e.received===11000000]);
  const rejectedRights=await db.prepare("SELECT COUNT(*) AS n FROM dedicated_demo_entitlements WHERE invoice_id IN (?,?)").bind(c.id,d.id).first();
  checks.push(["عدم منح حقوق تسليم للدفعات المتأخرة والزائدة",Number(rejectedRights.n)===0]);
  const distinct=await db.prepare("SELECT COUNT(*) AS n FROM dedicated_demo_events WHERE invoice_id IN (?,?,?,?)").bind(a.id,b.id,c.id,d.id).first();
  checks.push(["خمس سجلات تحويل فقط دون تكرار",Number(distinct.n)===5]);
  await cleanup();created=false;
  const count=checks.filter(x=>x[1]).length;
  return pilotPage('<h2>نتيجة اختبار الفواتير المستقلة: '+count+' / '+checks.length+'</h2><p>السعر لكل فاتورة: 10 USDT</p><ul>'+checks.map(([label,ok])=>'<li>'+(ok?'✓ ':'✗ ')+esc(label)+'</li>').join("")+'</ul><p>تم تنظيف سجلات التجربة. لا عناوين قابلة للدفع أو تحويل حقيقي أو إصدار وثائق نهائية. بقي تجهيز مصدر العناوين الحقيقي الآمن وآلية تجميع الأموال ومراقبة الشبكة. لم يفتح البيع.</p>',count===checks.length?200:500);
 }catch{if(created)try{await cleanup()}catch{}return dedicatedDemoForm(id,"تعذر إكمال اختبار الفواتير. راجع سجل الخادم.",503)}
}


// Watch-only derivation: no private production keys or seed accepted by this endpoint.
// All test addresses derive from a publicly known fixture and MUST NOT receive money.
function watchOnlyTronNode(xpub){
 if(typeof xpub!=="string"||!/^xpub[1-9A-HJ-NP-Za-km-z]{107}$/.test(xpub))throw new Error("public-branch-required");
 const node=HDNodeWallet.fromExtendedKey(xpub);
 if(!(node instanceof HDNodeVoidWallet)||node.depth!==4||node.index!==0)throw new Error("expected-external-branch");
 return node;
}
async function deriveWatchOnlyTron(node,index){
 if(!(node instanceof HDNodeVoidWallet)||!Number.isSafeInteger(index)||index<0||index>=0x80000000)throw new Error("invalid-public-index");
 const child=node.deriveChild(index),hex=child.address.slice(2).toLowerCase();
 return {index,hex,address:await base58TronAddress(hex)};
}
function addressDemoForm(message="",status=200){
 return pilotPage('<h2>اختبار توليد عناوين الفواتير</h2><p>اختبار بمفتاح عام من بيانات اصطناعية معلومة. لا تدخل كلمات استرداد أو مفاتيح خاصة. لا توجد عناوين معروضة للدفع.</p><p>'+esc(message)+'</p><form method="post" action="/address-source-test">'+ownerField+'<button>تشغيل اختبار توليد العناوين</button></form>',status);
}
async function handleAddressDemo(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return new Response("Use the official domain",{status:403});
 if(request.method==="GET")return addressDemoForm();
 if(request.method!=="POST")return addressDemoForm("طريقة غير مسموحة.",405);
 const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
 if(site==="cross-site"||(origin!==url.origin&&!((origin===null||origin==="null")&&site==="same-origin")))return addressDemoForm("افتح الصفحة مباشرة في المتصفح.",403);
 if(!env.DB||!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24)return addressDemoForm("إعدادات الاختبار غير مكتملة.",503);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return addressDemoForm("رمز المالك غير صحيح.",403);
 const db=env.DB,run=crypto.randomUUID();
 try{
  // Public deterministic fixture only. No private material from any actual wallet.
  const fixture=HDNodeWallet.fromSeed("0x"+"42".repeat(32)).derivePath("m/44'/195'/0'/0");
  const node=watchOnlyTronNode(fixture.neuter().extendedKey);
  const indices=[0,1,999,100000,1000000,2147483647];
  const children=await Promise.all(indices.map(i=>deriveWatchOnlyTron(node,i)));
  const expected=await Promise.all(indices.map(i=>base58TronAddress(fixture.deriveChild(i).address.slice(2).toLowerCase())));
  const rejects=fn=>{try{fn();return false}catch{return true}};
  const rejectsAsync=async fn=>{try{await fn();return false}catch{return true}};
  const checks=[
    ["قبول المفتاح العام فقط",node instanceof HDNodeVoidWallet&&!("privateKey" in node)],
    ["رفض المفتاح الخاص الممتد",rejects(()=>watchOnlyTronNode(fixture.extendedKey))],
    ["رفض مفتاح عام من مستوى اشتقاق غير صحيح",rejects(()=>watchOnlyTronNode(fixture.deriveChild(0).neuter().extendedKey))],
    ["مطابقة العناوين المشتقة علناً مع اشتقاق المفتاح التجريبي",children.every((v,i)=>v.address===expected[i])],
    ["صحة ترميز عناوين TRON", (await Promise.all(children.map(v=>validClaimedTronAddress(v.address)))).every(Boolean)],
    ["عناوين مختلفة للمؤشرات المختبرة",new Set(children.map(x=>x.address)).size===indices.length],
    ["إمكانية اشتقاق عنوان عند المؤشر المليون",children[4].index===1000000&&children[4].address===expected[4]],
    ["رفض المؤشرات المحمية أو السالبة",await rejectsAsync(()=>deriveWatchOnlyTron(node,2147483648))&&await rejectsAsync(()=>deriveWatchOnlyTron(node,-1))]
  ];
  await db.prepare("CREATE TABLE IF NOT EXISTS address_demo_allocations (slot INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL,invoice_ref TEXT NOT NULL UNIQUE,address_hex TEXT UNIQUE,mode TEXT NOT NULL CHECK(mode='test'))").run();
  const reserve=ref=>db.prepare("INSERT OR IGNORE INTO address_demo_allocations(run_id,invoice_ref,mode) VALUES(?,?,'test')").bind(run,ref).run();
  const refs=[run+"-A",run+"-B",run+"-C"];
  await Promise.all([reserve(refs[0]),reserve(refs[0]),reserve(refs[1]),reserve(refs[2])]);
  const rows=(await db.prepare("SELECT slot,invoice_ref FROM address_demo_allocations WHERE run_id=? ORDER BY slot").bind(run).all()).results;
  checks.push(["منع تخصيص مؤشرين للفاتورة نفسها أثناء التزامن",rows.length===3&&new Set(rows.map(x=>x.slot)).size===3]);
  for(const row of rows){
   const child=await deriveWatchOnlyTron(node,row.slot);
   await db.prepare("UPDATE address_demo_allocations SET address_hex=? WHERE slot=? AND run_id=? AND mode='test' AND address_hex IS NULL").bind(child.hex,row.slot,run).run();
  }
  const stored=(await db.prepare("SELECT slot,address_hex FROM address_demo_allocations WHERE run_id=?").bind(run).all()).results;
  checks.push(["حفظ عنوان مستقل واستعادته من المؤشر",stored.length===3&&new Set(stored.map(x=>x.address_hex)).size===3&&(await Promise.all(stored.map(async x=>(await deriveWatchOnlyTron(node,x.slot)).hex===x.address_hex))).every(Boolean)]);
  await db.prepare("DELETE FROM address_demo_allocations WHERE run_id=?").bind(run).run();
  const count=checks.filter(x=>x[1]).length;
  return pilotPage('<h2>نتيجة اختبار توليد العناوين: '+count+' / '+checks.length+'</h2><ul>'+checks.map(([label,ok])=>'<li>'+(ok?'✓ ':'✗ ')+esc(label)+'</li>').join("")+'</ul><p>تم اختبار مؤشرات متباعدة حتى المليون وما بعده، وليس توليد مليون عنوان فعلياً. جميع العناوين من بيانات اختبار معلومة ولم تُعرض. لم يتم إنشاء محفظة إنتاج أو استلام أموال. يلزم مصدر مفاتيح مستقل آمن وإثبات القدرة على الاستعادة والتجميع ودفع رسوم الشبكة قبل البيع.</p>',count===checks.length?200:500);
 }catch{try{await db.prepare("DELETE FROM address_demo_allocations WHERE run_id=?").bind(run).run()}catch{}return addressDemoForm("تعذر إكمال اختبار العناوين. راجع سجل الخادم.",503)}
}


// Read-only live fee assessment. No signing, funding, activation, or broadcast.
async function readTronFeeParameters(env){
 const headers={"Content-Type":"application/json"};
 if(env.TRON_GRID_API_KEY)headers["TRON-PRO-API-KEY"]=env.TRON_GRID_API_KEY;
 const res=await fetch("https://api.trongrid.io/wallet/getchainparameters",{method:"POST",headers,body:"{}",signal:AbortSignal.timeout(10000)});
 if(!res.ok)throw new Error("network-unavailable");
 const data=await res.json(),rows=data.chainParameter;
 if(!Array.isArray(rows))throw new Error("invalid-parameters");
 const value=k=>{const v=rows.find(x=>x.key===k)?.value;if(!Number.isSafeInteger(v)||v<=0)throw new Error("missing-parameter");return v};
 return {energy:value("getEnergyFee"),bandwidth:value("getTransactionFee"),activation:value("getCreateNewAccountFeeInSystemContract")};
}
function feeAssessmentForm(message="",status=200){
 return pilotPage('<h2>تقييم تكلفة تجميع USDT</h2><p>قراءة تعرفة شبكة TRON فقط، بدون إنشاء أو إرسال معاملة. الأرقام تقديرية ولا تشمل جميع تكاليف التشغيل.</p><p>'+esc(message)+'</p><form method="post" action="/sweep-cost"><label>سعر TRX بالدولار (اختياري، من مصدر أسعار تثق به)<input name="trxPrice" type="number" min="0.000001" max="1000" step="any" dir="ltr"></label>'+ownerField+'<button>قراءة الرسوم الحالية وتقدير التكلفة</button></form>',status);
}
async function handleFeeAssessment(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return new Response("Use the official domain",{status:403});
 if(request.method==="GET")return feeAssessmentForm();
 if(request.method!=="POST")return feeAssessmentForm("طريقة غير مسموحة.",405);
 const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
 if(site==="cross-site"||(origin!==url.origin&&!((origin===null||origin==="null")&&site==="same-origin")))return feeAssessmentForm("افتح الصفحة مباشرة في المتصفح.",403);
 if(!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24)return feeAssessmentForm("إعدادات الاختبار غير مكتملة.",503);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return feeAssessmentForm("رمز المالك غير صحيح.",403);
 const p=(form.get("trxPrice")||"").trim(),price=p?Number(p):null;
 if(p&&(!Number.isFinite(price)||price<=0||price>1000))return feeAssessmentForm("سعر TRX غير صالح.",400);
 try{
  const fees=await readTronFeeParameters(env);
  // Scenario inputs only; actual Energy and bytes must be estimated for a specific transaction.
  const fmt=n=>n.toFixed(6).replace(/0+$/,"").replace(/\.$/,"");
  const scenarios=[65000,130000].map(energy=>{
   const trx=(energy*fees.energy+400*fees.bandwidth+fees.activation)/1000000;
   return '<li>سيناريو '+energy.toLocaleString("en-US")+' Energy و400 بايت وعمولة إنشاء حساب واحدة: '+fmt(trx)+' TRX لكل عنوان'+(price===null?'':' (حوالي '+(trx*price).toFixed(2)+' USD)')+'؛ 100 ألف عنوان: '+fmt(trx*100000)+' TRX.</li>';
  }).join("");
  return pilotPage('<h2>تمت قراءة تعرفة الشبكة</h2><p dir="ltr">'+esc(new Date().toISOString())+'</p><ul><li>Energy: '+fees.energy+' SUN لكل وحدة.</li><li>Bandwidth: '+fees.bandwidth+' SUN لكل بايت.</li><li>رسم إنشاء الحساب النظامي: '+fmt(fees.activation/1000000)+' TRX.</li></ul><h3>تقدير عند حرق TRX دون موارد مفوضة</h3><ul>'+scenarios+'</ul><p>هذه سيناريوهات افتراضية، وليست عروض أسعار أو تقديراً لمعاملة فعلية. قد توجد رسوم تفعيل ونقل موارد إضافية، وقد تخفض الموارد المفوضة أو المجمدة تكلفة الحرق مقابل تكلفة أخرى. سعر البيع 10 USDT.</p><p>لم تُنشأ عناوين دفع، ولم تُرسل معاملات أو أموال. يجب التحقق من تكلفة فعلية وقدرة الاستعادة والتوقيع الآمن قبل تفعيل البيع.</p>');
 }catch{return feeAssessmentForm("تعذرت قراءة تعرفة الشبكة الحالية. لا نستخدم أرقاماً بديلة غير مؤكدة.",503)}
}


// Candidate provider preflight. GET-only external API calls; no live invoice, custody,
// payout, callback or fulfillment is enabled. Merchant eligibility must be confirmed separately.
function gatewayCheckForm(message="",status=200){
 return pilotPage('<h2>فحص بوابة NOWPayments</h2><p>قراءة حالة الخدمة والحد الأدنى للدفع فقط. لا ينشئ هذا الفحص فاتورة أو تحويلًا أو حسابًا لدى المزود.</p><p>'+esc(message)+'</p><form method="post" action="/gateway-check">'+ownerField+'<button>فحص الاتصال ومتطلبات الدفع</button></form>',status);
}
async function handleGatewayCheck(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return new Response("Use the official domain",{status:403});
 if(request.method==="GET")return gatewayCheckForm();
 if(request.method!=="POST")return gatewayCheckForm("طريقة غير مسموحة.",405);
 const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
 if(site==="cross-site"||(origin!==url.origin&&!((origin===null||origin==="null")&&site==="same-origin")))return gatewayCheckForm("افتح الصفحة مباشرة في المتصفح.",403);
 if(!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24)return gatewayCheckForm("إعدادات الاختبار غير مكتملة.",503);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return gatewayCheckForm("رمز المالك غير صحيح.",403);
 const headers={Accept:"application/json"};
 const key=String(env.NOWPAYMENTS_API_KEY||"").trim();
 // Never print response bodies, request headers, credentials or exception messages.
 async function probe(path,auth){
  try{
   const res=await fetch("https://api.nowpayments.io/v1/"+path,{method:"GET",headers:auth?{...headers,"x-api-key":key}:headers,redirect:"manual",signal:AbortSignal.timeout(12000)});
   let data=null;try{data=await res.json()}catch{}
   const diagnosis="HTTP "+res.status+(res.status>=300&&res.status<400?" — إعادة توجيه":!data?" — استجابة غير JSON":"");
   return {ok:res.ok,data,diagnosis};
  }catch(e){return {ok:false,data:null,diagnosis:e?.name==="TimeoutError"||e?.name==="AbortError"?"انتهت مهلة الاتصال":"تعذر الاتصال على مستوى الشبكة"}}
 }
 const query=new URLSearchParams({currency_from:"usdttrc20",currency_to:"usdttrc20",is_fixed_rate:"false",is_fee_paid_by_user:"false"});
 const [status,coins,minimum]=await Promise.all([
  probe("status",false),
  key?probe("merchant/coins",true):Promise.resolve(null),
  key?probe("min-amount?"+query.toString(),true):Promise.resolve(null)
 ]);
 const online=status.ok&&String(status.data?.message||"").trim().toUpperCase()==="OK";
 const list=Array.isArray(coins?.data?.selectedCurrencies)?coins.data.selectedCurrencies:Array.isArray(coins?.data?.currencies)?coins.data.currencies:null;
 const enabled=list?list.some(c=>typeof c==="string"&&c.toLowerCase()==="usdttrc20"):null;
 const raw=String(minimum?.data?.min_amount??"");
 const min=minimum?.ok&&/^\d{1,10}(\.\d{1,12})?$/.test(raw)&&Number(raw)>0?Number(raw):null;
 const line=(name,value)=>'<li>'+esc(name)+': <span dir="auto">'+esc(value)+'</span></li>';
 return pilotPage('<h2>تشخيص بوابة NOWPayments</h2><ul>'+[
  line("حالة الخدمة",status.diagnosis+(online?" — OK":"")),
  line("المفتاح محفوظ",key?"نعم":"لا"),
  line("فحص حساب التاجر / merchant/coins",coins?.diagnosis||"لم يتم"),
  line("USDT TRC20 ضمن العملات المختارة",enabled===null?"غير متأكد":enabled?"نعم":"لا"),
  line("فحص الحد الأدنى / min-amount",minimum?.diagnosis||"لم يتم"),
  line("الحد الأدنى",min===null?"غير متاح":min+" USDT"),
  line("ملاءمة مبلغ 10 USDT",min===null?"غير مؤكدة":min<=10?"ممكن مبدئيًا":"غير مناسب حاليًا")
 ].join("")+'</ul><p>رمز 401 يشير عادة إلى مشكلة مصادقة، و403 إلى منع الوصول أو صلاحياته، و429 إلى حد الطلبات، و5xx إلى مشكلة لدى الخدمة أو الوسيط. لا نستنتج سببًا نهائيًا من الرمز وحده.</p><p>لم تُنشأ فاتورة أو تُرسل أموال. لا تظهر المفاتيح أو بيانات الاستجابة الخام. أهلية التاجر ورسوم الحساب وتكلفة السحب ما زالت بحاجة إلى تأكيد.</p>');
}


// Preview IPN authentication only. No production invoice or payment may be settled here.
const npIPNPath="/api/nowpayments/ipn";
function npIPNReply(status,message){return new Response(message,{status,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}})}
function npSorted(value,depth=0){
 if(depth>24)throw new Error("nested");
 if(Array.isArray(value))return value.map(v=>npSorted(v,depth+1));
 if(value!==null&&typeof value==="object"){
  const sorted=Object.create(null);
  for(const k of Object.keys(value).sort())sorted[k]=npSorted(value[k],depth+1);
  return sorted;
 }
 return value;
}
function npCanonical(payload){return JSON.stringify(npSorted(payload))}
async function npHmacKey(secret){return crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-512"},false,["sign","verify"])}
async function npSign(secret,payload){
 const bytes=await crypto.subtle.sign("HMAC",await npHmacKey(secret),new TextEncoder().encode(npCanonical(payload)));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
}
async function npVerify(secret,payload,sig){
 if(typeof sig!=="string"||!/^[0-9a-f]{128}$/i.test(sig))return false;
 const bytes=Uint8Array.from(sig.match(/../g),x=>parseInt(x,16));
 return crypto.subtle.verify("HMAC",await npHmacKey(secret),bytes,new TextEncoder().encode(npCanonical(payload)));
}
async function npReadJSON(request){
 const max=32768,length=request.headers.get("Content-Length");
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>max))return null;
 if(!request.body)return null;
 const reader=request.body.getReader(),parts=[];let size=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();return null}parts.push(value)}
  const all=new Uint8Array(size);let offset=0;
  for(const p of parts){all.set(p,offset);offset+=p.byteLength}
  const data=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(all));
  if(!data||typeof data!=="object"||Array.isArray(data))return null;
  return data;
 }catch{return null}finally{reader.releaseLock()}
}
async function handleNPIPN(request,env){
 if(new URL(request.url).hostname!==officialHost)return npIPNReply(403,"Official domain required");
 if(request.method==="GET"||request.method==="HEAD")return npIPNReply(200,request.method==="HEAD"?null:"IPN preview endpoint; checkout disabled");
 if(request.method!=="POST")return npIPNReply(405,"Method not allowed");
 const secret=String(env.NOWPAYMENTS_IPN_SECRET||"").trim();
 if(!secret)return npIPNReply(503,"IPN not configured");
 const sig=request.headers.get("x-nowpayments-sig");
 if(!sig||!/^[0-9a-f]{128}$/i.test(sig))return npIPNReply(401,"Invalid signature");
 const payload=await npReadJSON(request);
 if(!payload)return npIPNReply(400,"Invalid payload");
 try{
  if(!await npVerify(secret,payload,sig))return npIPNReply(401,"Invalid signature");
  // Only this fixed synthetic self-test is acknowledged. Actual callbacks are
  // explicitly NOT acknowledged as processed while checkout is disabled.
  if(Object.keys(payload).length===2&&payload.kind==="humanity-preview-self-test"&&payload.version===1)return npIPNReply(200,"Authenticated synthetic test");
  if(npLiveEnabled(env)&&env.DB){
   const paymentId=npPaymentId(payload.payment_id);
   if(paymentId){
    try{
     const row=await env.DB.prepare("SELECT * FROM np_owner_pilot WHERE slot=1 AND payment_id=? AND state='quoted'").bind(paymentId).first();
     if(row&&payload.order_id===row.order_id){
      await npLiveSchema(env.DB);
      const observed=await npObserve(env,row,"ipn");
      if(observed.http===200)return npIPNReply(200,"Owner pilot observation recorded; public fulfillment disabled");
     }
    }catch{}
   }
  }
  if(humanityCheckoutApproved(env)&&env.DB){
   const paymentId=npPaymentId(payload.payment_id);
   if(paymentId&&typeof payload.order_id==="string"&&payload.order_id.startsWith("humanity-commercial-")){
    try{
     await humanityCheckoutSchema(env.DB);
     const row=await env.DB.prepare("SELECT * FROM commercial_invoice_v1 WHERE payment_id=? AND order_id=? AND state='quoted'").bind(paymentId,payload.order_id).first();
     if(row){const observed=await humanityCommercialObserve(env,row);if(observed.decision!=="provider-unavailable"&&observed.decision!=="not-ready")return npIPNReply(200,"Commercial observation recorded");}
    }catch{}
   }
  }
  return npIPNReply(503,"Checkout disabled; notification not processed");
 }catch{return npIPNReply(400,"Invalid payload")}
}
function npIPNTestForm(message="",status=200){
 return pilotPage('<h2>اختبار حماية إشعارات الدفع</h2><p>اختبار التوقيع باستخدام المفتاح المخزن بالخادم دون كشفه. لا إنشاء فواتير أو استقبال دفعات.</p><p>'+esc(message)+'</p><form method="post" action="/gateway-ipn-test">'+ownerField+'<button>اختبار التوقيع والتحقق</button></form>',status);
}
async function handleNPIPNTest(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return npIPNReply(403,"Official domain required");
 if(request.method==="GET")return npIPNTestForm();
 if(request.method!=="POST")return npIPNTestForm("طريقة غير مسموحة.",405);
 const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
 if(site==="cross-site"||(origin!==url.origin&&!((origin===null||origin==="null")&&site==="same-origin")))return npIPNTestForm("افتح الصفحة مباشرة في المتصفح.",403);
 if(!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24)return npIPNTestForm("إعدادات الاختبار غير مكتملة.",503);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return npIPNTestForm("رمز المالك غير صحيح.",403);
 const secret=String(env.NOWPAYMENTS_IPN_SECRET||"").trim();
 if(!secret)return npIPNTestForm("مفتاح NOWPAYMENTS_IPN_SECRET غير موجود بالخادم.",503);
 try{
  const payload={version:1,kind:"humanity-preview-self-test"};
  const sig=await npSign(secret,payload);
  const send=(body,signature)=>handleNPIPN(new Request("https://"+officialHost+npIPNPath,{method:"POST",headers:{"Content-Type":"application/json",...(signature?{"x-nowpayments-sig":signature}:{})},body:JSON.stringify(body)}),env);
  const realFixture={payment_id:123456789,payment_status:"finished",pay_currency:"usdttrc20",actually_paid:10,order_id:"synthetic-only"};
  const nested={z:1,a:{z:2,a:3},b:[{z:4,a:5}]};
  const tests=[
   ["المفتاح السري موجود في الخادم",true],
   ["ترتيب حقول JSON الداخلية والخارجية",npCanonical(nested)==='{"a":{"a":3,"z":2},"b":[{"a":5,"z":4}],"z":1}'],
   ["مطابقة HMAC-SHA512 مع متجه RFC 4231",await (async()=>{const key=await crypto.subtle.importKey("raw",new Uint8Array(20).fill(11),{name:"HMAC",hash:"SHA-512"},false,["sign"]);const b=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode("Hi There"));return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("")==="87aa7cdea5ef619d4ff0b4241a1d6cb02379f4e2ce4ec2787ad0b30545e17cdedaa833b7d6b8a702038b274eaea3f4e4be9d914eeb61f1702e696c203a126854"})()],
   ["قبول رسالة الاختبار الموقعة", (await send(payload,sig)).status===200],
   ["رفض تغيير البيانات بعد التوقيع",(await send({...payload,version:2},sig)).status===401],
   ["رفض الإشعار دون توقيع",(await send(payload,null)).status===401],
   ["رفض التوقيع بمفتاح مختلف",(await send(payload,await npSign(secret+"-wrong",payload))).status===401],
   ["عدم تسوية إشعار دفع أثناء إغلاق المبيعات",(await send(realFixture,await npSign(secret,realFixture))).status===503]
  ];
  const count=tests.filter(x=>x[1]).length;
  return pilotPage('<h2>نتيجة حماية الإشعارات: '+count+' / '+tests.length+'</h2><ul>'+tests.map(([label,ok])=>'<li>'+(ok?'✓ ':'✗ ')+esc(label)+'</li>').join("")+'</ul><p>هذا اختبار داخلي للتوقيع، وليس إشعارًا واردًا من NOWPayments. لم يسجل أي مبلغ أو يرسل بريدًا. نقطة الإشعار في وضع المعاينة ولا تعالج الدفعات الحقيقية بعد.</p>',count===tests.length?200:500);
 }catch{return npIPNTestForm("تعذر تنفيذ اختبار التوقيع.",503)}
}


// Provider settlement policy. Only a server-authenticated GET payment response may be passed here; an IPN alone cannot authorize delivery.
function npMicro(value){
 if(typeof value!=="number"&&typeof value!=="string")return null;
 const raw=String(value);
 if(!/^\d{1,9}(?:\.\d{1,6})?$/.test(raw))return null;
 const [whole,fraction=""]=raw.split(".");
 return Number(whole)*1000000+Number(fraction.padEnd(6,"0"));
}
function npPaymentId(value){
 if(typeof value==="number"&&!Number.isSafeInteger(value))return null;
 if(typeof value!=="string"&&typeof value!=="number")return null;
 return /^[1-9]\d{0,29}$/.test(String(value))?String(value):null;
}
function npSettlement(invoice,remote){
 if(!invoice||!remote||!npPaymentId(invoice.payment_id)||typeof invoice.order_id!=="string"||!invoice.order_id||typeof invoice.pay_address!=="string"||!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(invoice.pay_address)||invoice.amount_microusd!==10000000)return "invalid-invoice";
 if(npPaymentId(remote.payment_id)!==npPaymentId(invoice.payment_id)||remote.order_id!==invoice.order_id||remote.pay_address!==invoice.pay_address)return "identity-mismatch";
 if(remote.pay_currency!=="usdttrc20"||npMicro(remote.pay_amount)!==invoice.amount_microusd)return "quote-mismatch";
 const paid=npMicro(remote.actually_paid);
 if(paid===null)return "review";
 if(["failed","refunded","expired"].includes(remote.payment_status))return paid>0?"review":"closed";
 if(paid>invoice.amount_microusd)return "review";
 if(remote.payment_status==="finished"){
  if(paid!==invoice.amount_microusd||remote.outcome_currency!=="usdttrc20")return "review";
  const outcome=npMicro(remote.outcome_amount);
  if(outcome===null||outcome<=0||outcome>paid)return "review";
  return "eligible";
 }
 if(!["waiting","confirming","confirmed","sending","spending","partially_paid"].includes(remote.payment_status))return "review";
 return paid>0&&paid<invoice.amount_microusd?"partial":"pending";
}

function npReadinessForm(message="",status=200){
 return pilotPage('<h2>جاهزية التسوية التجارية</h2><p>اختبار محلي لسياسة المطابقة النهائية، وفحص الاتصال الفعلي للقراءة فقط. لا ينشئ عنوان دفع أو فاتورة حقيقية.</p><p>'+esc(message)+'</p><form method="post" action="/gateway-readiness">'+ownerField+'<button>فحص الجاهزية</button></form>',status);
}
async function handleNPReadiness(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return npIPNReply(403,"Official domain required");
 if(request.method==="GET")return npReadinessForm();
 if(request.method!=="POST")return npReadinessForm("طريقة غير مسموحة.",405);
 const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
 if(site==="cross-site"||(origin!==url.origin&&!((origin===null||origin==="null")&&site==="same-origin")))return npReadinessForm("افتح الصفحة مباشرة.",403);
 if(!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24)return npReadinessForm("إعدادات الاختبار غير مكتملة.",503);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return npReadinessForm("رمز المالك غير صحيح.",403);
 const fixture={payment_id:"1234567",order_id:"fixture-order",pay_address:"T"+"A".repeat(33),amount_microusd:10000000};
 const good={payment_id:1234567,order_id:fixture.order_id,pay_address:fixture.pay_address,pay_currency:"usdttrc20",pay_amount:10,actually_paid:10,outcome_currency:"usdttrc20",outcome_amount:9.9,payment_status:"finished"};
 const cases=[["مطابقة دفعة مكتملة",{},"eligible"],["عدم التسليم أثناء الانتظار",{"payment_status":"waiting","actually_paid":0},"pending"],["عدم التسليم أثناء التأكيد",{"payment_status":"confirmed"},"pending"],["رفض رقم دفع مختلف",{"payment_id":1234568},"identity-mismatch"],["رفض طلب مختلف",{"order_id":"another"},"identity-mismatch"],["رفض عنوان مختلف",{"pay_address":"TBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB"},"identity-mismatch"],["رفض شبكة مختلفة",{"pay_currency":"usdterc20"},"quote-mismatch"],["رفض فاتورة بقيمة غير 10",{"pay_amount":9.99},"quote-mismatch"],["عدم تسليم دفعة ناقصة",{"actually_paid":9.99,"payment_status":"partially_paid"},"partial"],["مراجعة إنهاء دفعة ناقصة",{"actually_paid":9.99},"review"],["مراجعة دفعة زائدة",{"actually_paid":11},"review"],["مراجعة مبلغ مسترد",{"payment_status":"refunded"},"review"],["رفض نتيجة بعملة أخرى",{"outcome_currency":"trx"},"review"],["مراجعة صافي غير صالح",{"outcome_amount":0},"review"],["مراجعة حالة غير معروفة",{"payment_status":"unknown"},"review"]];
 const results=cases.map(([label,override,want])=>[label,npSettlement(fixture,{...good,...override})===want]);
 let service="غير متأكد",minimum="غير متاح";
 const key=String(env.NOWPAYMENTS_API_KEY||"").trim();
 try{
  if(key){
   const query=new URLSearchParams({currency_from:"usdttrc20",currency_to:"usdttrc20",is_fixed_rate:"false",is_fee_paid_by_user:"false"});
   const res=await fetch("https://api.nowpayments.io/v1/min-amount?"+query,{headers:{Accept:"application/json","x-api-key":key},redirect:"manual",signal:AbortSignal.timeout(10000)});
   service="HTTP "+res.status;
   if(res.ok){const value=(await res.json()).min_amount;if(typeof value==="number"&&Number.isFinite(value)&&value>0)minimum=String(value)+" USDT"}
  }
 }catch{}
 const count=results.filter(x=>x[1]).length;
 return pilotPage('<h2>اختبار سياسة التسوية: '+count+' / '+results.length+'</h2><ul>'+results.map(([label,ok])=>'<li>'+(ok?'✓ ':'✗ ')+esc(label)+'</li>').join("")+'</ul><p>فحص الحد الأدنى لدى المزود: '+esc(service)+' — '+esc(minimum)+'</p><p>مفتاح IPN: '+(env.NOWPAYMENTS_IPN_SECRET?'محفوظ':'غير موجود')+'</p><h3>متطلبات ما قبل الدفع الحقيقي</h3><p>تأكيد أهلية التاجر والرسوم والسحب، وتأكيد أن المزود يستطيع إصدار فاتورة بمبلغ 10 USDT بالضبط، ثم ربط إنشاء الفاتورة والاستعلام الموثق والتسوية الذرية والتسليم النهائي. لا يكفي إشعار IPN وحده. هذا الفحص لا يسوي أموالًا أو يصدر وثائق تجارية.</p>',count===results.length?200:500);
}


// Single owner-only production pilot, hard-gated by separate explicit approval.
// No public sales, payout, automatic fulfillment, or automatic create retries.
function npLiveEnabled(env){return false; /* Retired by owner request. No new provider pilot. */}
async function npLiveSchema(db){
 await db.batch([
  db.prepare("CREATE TABLE IF NOT EXISTS np_owner_pilot (slot INTEGER PRIMARY KEY CHECK(slot=1),draft_id TEXT NOT NULL UNIQUE,order_id TEXT NOT NULL UNIQUE,payment_id TEXT UNIQUE,pay_address TEXT UNIQUE,created_at INTEGER NOT NULL,state TEXT NOT NULL CHECK(state IN ('creating','quoted','review')),amount_microusd INTEGER NOT NULL CHECK(amount_microusd=10000000))"),
  db.prepare("CREATE TABLE IF NOT EXISTS np_owner_observations (payment_id TEXT NOT NULL,observed_at INTEGER NOT NULL,provider_status TEXT NOT NULL,decision TEXT NOT NULL,paid_microusd INTEGER,source TEXT NOT NULL CHECK(source IN ('owner','ipn')),PRIMARY KEY(payment_id,observed_at,source))"),
  db.prepare("CREATE TABLE IF NOT EXISTS np_owner_delivery_gate (payment_id TEXT PRIMARY KEY REFERENCES np_owner_pilot(payment_id),order_id TEXT NOT NULL UNIQUE,draft_id TEXT NOT NULL UNIQUE,amount_microusd INTEGER NOT NULL CHECK(amount_microusd=10000000),state TEXT NOT NULL CHECK(state IN ('eligible','hold')),updated_at INTEGER NOT NULL,reason TEXT NOT NULL)"),
  db.prepare("CREATE TABLE IF NOT EXISTS np_owner_pdf_outbox (payment_id TEXT PRIMARY KEY REFERENCES np_owner_delivery_gate(payment_id),order_id TEXT NOT NULL UNIQUE,state TEXT NOT NULL CHECK(state IN ('pending','sending','accepted','review','unknown')),updated_at INTEGER NOT NULL,provider_id TEXT)")
 ]);
}
async function npLiveRequest(env,path,body){
 const key=String(env.NOWPAYMENTS_API_KEY||"").trim();
 if(!key)throw new Error("api-not-configured");
 const res=await fetch("https://api.nowpayments.io/v1/"+path,{method:body?"POST":"GET",headers:{Accept:"application/json","x-api-key":key,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"manual",signal:AbortSignal.timeout(15000)});
 let data=null;try{data=await res.json()}catch{}
 return {ok:res.ok,http:res.status,data};
}
async function npObserve(env,row,source){
 if(!row||row.state!=="quoted"||!npPaymentId(row.payment_id))return {decision:"not-ready",http:0};
 const result=await npLiveRequest(env,"payment/"+encodeURIComponent(row.payment_id));
 if(!result.ok)return {decision:"provider-unavailable",http:result.http};
 const remote=result.data,decision=npSettlement(row,remote);
 const status=String(remote?.payment_status||"unknown");
 const safeStatus=/^[a-z_]{1,32}$/.test(status)?status:"unknown";
 const now=Date.now();
 const statements=[env.DB.prepare("INSERT OR IGNORE INTO np_owner_observations(payment_id,observed_at,provider_status,decision,paid_microusd,source) VALUES(?,?,?,?,?,?)").bind(row.payment_id,now,safeStatus,decision,npMicro(remote?.actually_paid),source)];
 // This gate can queue a private owner test only; never public sales or revenue.
 // A hold is sticky; no later or out-of-order observation clears it automatically.
 const gateState=npGateDecision(decision);
 if(npLiveEnabled(env)&&gateState){
  statements.push(env.DB.prepare("INSERT INTO np_owner_delivery_gate(payment_id,order_id,draft_id,amount_microusd,state,updated_at,reason) SELECT payment_id,order_id,draft_id,amount_microusd,?,?,? FROM np_owner_pilot WHERE slot=1 AND payment_id=? AND order_id=? AND draft_id=? AND state='quoted' ON CONFLICT(payment_id) DO UPDATE SET state=CASE WHEN np_owner_delivery_gate.state='hold' OR excluded.state='hold' THEN 'hold' ELSE 'eligible' END,updated_at=MAX(np_owner_delivery_gate.updated_at,excluded.updated_at),reason=CASE WHEN np_owner_delivery_gate.state='hold' THEN np_owner_delivery_gate.reason ELSE excluded.reason END").bind(gateState,now,decision,row.payment_id,row.order_id,row.draft_id));
 }
 if(npLiveEnabled(env)&&decision==="eligible"){
  statements.push(env.DB.prepare("INSERT OR IGNORE INTO np_owner_pdf_outbox(payment_id,order_id,state,updated_at) SELECT payment_id,order_id,'pending',? FROM np_owner_delivery_gate WHERE payment_id=? AND order_id=? AND draft_id=? AND state='eligible'").bind(now,row.payment_id,row.order_id,row.draft_id));
 }
 await env.DB.batch(statements);
 const gate=await env.DB.prepare("SELECT state FROM np_owner_delivery_gate WHERE payment_id=? AND order_id=? AND draft_id=?").bind(row.payment_id,row.order_id,row.draft_id).first();
 let delivery="not-issued";
 if(npLiveEnabled(env)&&decision==="eligible"&&gate?.state==="eligible"){
  try{delivery=await npOwnerPDFDispatch(env,row)}catch{delivery="review-required"}
 }
 return {decision,http:result.http,status:safeStatus,gate:gate?.state||"not-issued",delivery};
}
function npOwnerForm(env,id="",message="",status=200){
 const enabled=npLiveEnabled(env);
 return pilotPage('<h2>ربط طلب تجريبي بفاتورة المزود</h2><p>هذه الصفحة خاصة بالمالك. لا تفتح المبيعات للجمهور. إنشاء فاتورة فعلية '+(enabled?'مسموح لاختبار واحد فقط بعد الموافقة الصريحة':'مقفل إلى حين تأكيد الأهلية والرسوم')+'.</p><p>'+esc(message)+'</p><form method="post" action="/gateway-order-pilot">'+ownerField+'<label>رقم المسودة الموثقة<input name="draft" dir="ltr" maxlength="36" value="'+esc(uuidFormat.test(id)?id:"")+'" required></label><button name="action" value="preflight">فحص جاهزية الفاتورة دون إنشائها</button><p><button name="action" value="status">قراءة حالة فاتورة موجودة</button></p>'+(enabled?'<label><input type="checkbox" name="confirm" value="yes"> أوافق على إنشاء فاتورة حقيقية واحدة للاختبار فقط دون تحويل تلقائي.</label><button name="action" value="create">إنشاء فاتورة الاختبار الحقيقية</button>':'')+'</form><p>لن يرسل هذا المسار أموالًا أو وثائق تجارية، ولا يعرض عنوان دفع. بعد الدفع التجريبي المؤكد فقط قد يرسل ملفين تجريبيين إلى بريد المالك. يجب مراجعة نتيجة الفاتورة وتكلفة الاختبار أولًا.</p>',status);
}
async function handleNPOwnerOrder(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return npIPNReply(403,"Official domain required");
 if(request.method==="GET")return npOwnerForm(env,url.searchParams.get("draft")||"");
 if(request.method!=="POST")return npOwnerForm(env,"","طريقة غير مسموحة.",405);
 const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
 if(site==="cross-site"||(origin!==url.origin&&!((origin===null||origin==="null")&&site==="same-origin")))return npOwnerForm(env,"","افتح الصفحة مباشرة.",403);
 if(!env.DB||!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24||!env.MAIL_TEST_TO)return npOwnerForm(env,"","إعدادات الاختبار غير مكتملة.",503);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return npOwnerForm(env,"","رمز المالك غير صحيح.",403);
 const id=(form.get("draft")||"").trim().toLowerCase(),action=form.get("action");
 if(!uuidFormat.test(id)||!["preflight","status","create"].includes(action))return npOwnerForm(env,"","طلب غير صالح.",400);
 try{
  const draft=await env.DB.prepare("SELECT id,email,amount_microusd FROM registration_demo_drafts WHERE id=? AND status='verified_test_draft'").bind(id).first();
  if(!draft||draft.email!==env.MAIL_TEST_TO.trim().toLowerCase()||draft.amount_microusd!==10000000)return npOwnerForm(env,id,"لا توجد مسودة موثقة مطابقة.",404);
  await npLiveSchema(env.DB);
  const row=await env.DB.prepare("SELECT * FROM np_owner_pilot WHERE slot=1").first();
  if(action==="status"){
   if(!row||row.draft_id!==id)return npOwnerForm(env,id,"لا توجد فاتورة لهذا الطلب.",404);
   if(row.state!=="quoted")return npOwnerForm(env,id,"محاولة إنشاء سابقة تحتاج مراجعة يدوية لدى المزود. لا تكرر الإنشاء.",409);
   const result=await npObserve(env,row,"owner");
   return npOwnerForm(env,id,"رقم الدفع: "+row.payment_id+" | حالة المزود: "+(result.status||"غير متاحة")+" | القرار: "+result.decision+" | حق التسليم التجريبي: "+(result.gate||"not-issued")+" | إرسال الوثائق التجريبية: "+(result.delivery||"not-issued")+" | HTTP "+result.http);
  }
  const query=new URLSearchParams({currency_from:"usdttrc20",currency_to:"usdttrc20",is_fixed_rate:"false",is_fee_paid_by_user:"false"});
  const minimum=await npLiveRequest(env,"min-amount?"+query);
  const raw=String(minimum.data?.min_amount??"");
  const min=minimum.ok&&/^\d{1,9}(?:\.\d{1,12})?$/.test(raw)&&Number(raw)>0?Number(raw):null;
  const ready=min!==null&&min<=10&&!!env.NOWPAYMENTS_IPN_SECRET;
  if(action==="preflight"){const checks=npGateChecks();return npOwnerForm(env,id,"المسودة موثقة. الحد الأدنى: "+(min===null?"غير متاح (HTTP "+minimum.http+")":min+" USDT")+"؛ مفتاح IPN: "+(env.NOWPAYMENTS_IPN_SECRET?"موجود":"غير موجود")+"؛ ملاءمة أولية: "+(ready?"نعم":"غير مؤكدة")+"؛ فحص سياسة حق التسليم: "+checks.filter(x=>x[1]).length+"/"+checks.length+"؛ هذا الفحص لا ينشئ فاتورة.");}
  if(!npLiveEnabled(env)||form.get("confirm")!=="yes"||!ready)return npOwnerForm(env,id,"إنشاء الفاتورة مقفل أو لم تتحقق الشروط.",403);
  if(row)return npOwnerForm(env,id,"تم حجز محاولة الاختبار الوحيدة سابقًا. راجع المزود أو اقرأ الحالة.",409);
  const orderId="humanity-owner-"+id;
  const claim=await env.DB.prepare("INSERT OR IGNORE INTO np_owner_pilot(slot,draft_id,order_id,created_at,state,amount_microusd) VALUES(1,?,?,?,'creating',10000000)").bind(id,orderId,Date.now()).run();
  if(Number(claim.meta?.changes)!==1)return npOwnerForm(env,id,"تم حجز محاولة الاختبار مسبقًا.",409);
  // Do not retry a POST after an ambiguous response: provider might have created the payment.
  const result=await npLiveRequest(env,"payment",{price_amount:10,price_currency:"usd",pay_amount:10,pay_currency:"usdttrc20",order_id:orderId,order_description:"Owner-only digital anthology integration test",ipn_callback_url:"https://"+officialHost+npIPNPath,is_fixed_rate:false,is_fee_paid_by_user:false});
  const p=result.data,pid=npPaymentId(p?.payment_id);
  const valid=result.ok&&pid&&p.order_id===orderId&&p.pay_currency==="usdttrc20"&&npMicro(p.pay_amount)===10000000&&p.payment_status==="waiting"&&await validClaimedTronAddress(p.pay_address);
  if(!valid){
   await env.DB.prepare("UPDATE np_owner_pilot SET state='review',payment_id=? WHERE slot=1 AND state='creating'").bind(pid).run();
   return npOwnerForm(env,id,"استجابة الإنشاء تحتاج مراجعة (HTTP "+result.http+"). لم يُعرض عنوان ولم يُسمح بالدفع. لا تكرر المحاولة.",409);
  }
  await env.DB.prepare("UPDATE np_owner_pilot SET state='quoted',payment_id=?,pay_address=? WHERE slot=1 AND state='creating'").bind(pid,p.pay_address).run();
  return npOwnerForm(env,id,"أنشئت فاتورة اختبار واحدة بقيمة 10 USDT. رقم الدفع: "+pid+". لا تدفع قبل مراجعة الفاتورة والرسوم؛ لم يُعرض عنوان دفع.");
 }catch{return npOwnerForm(env,id,"تعذر إكمال الطلب. إذا سبق طلب الإنشاء، راجع المزود قبل أي إعادة.",503)}
}


// Only authenticated provider GET observations can reach this policy.
function npGateDecision(decision){
 if(decision==="eligible")return "eligible";
 if(["review","closed","identity-mismatch","quote-mismatch","invalid-invoice"].includes(decision))return "hold";
 return null;
}
function npGateChecks(){
 const cases=[["دفع مطابق مكتمل","eligible","eligible"],["قيد الانتظار","pending",null],["دفعة جزئية","partial",null],["مبلغ يحتاج مراجعة","review","hold"],["دفع مغلق أو مسترد","closed","hold"],["عدم تطابق الهوية","identity-mismatch","hold"],["عدم تطابق الفاتورة","quote-mismatch","hold"],["انقطاع المزود","provider-unavailable",null]];
 return cases.map(([label,d,want])=>[label,npGateDecision(d)===want]);
}


// Owner-only paid pilot delivery. Test documents are deliberately watermarked.
// A single dispatch claim is never automatically reset, even after ambiguous network errors.
async function npOwnerPDFDispatch(env,row){
 if(!npLiveEnabled(env)||!env.RESEND_API_KEY||!env.MAIL_TEST_TO||!env.BROWSER)return "not-configured";
 const db=env.DB;
 const record=await db.prepare("SELECT d.name,d.country,d.message,d.email,p.order_id AS order_ref,o.state FROM np_owner_pdf_outbox o JOIN np_owner_pilot p ON p.payment_id=o.payment_id JOIN np_owner_delivery_gate g ON g.payment_id=p.payment_id JOIN registration_demo_drafts d ON d.id=p.draft_id WHERE p.slot=1 AND p.payment_id=? AND p.order_id=? AND p.draft_id=? AND p.state='quoted' AND g.state='eligible' AND d.status='verified_test_draft' AND d.amount_microusd=10000000").bind(row.payment_id,row.order_id,row.draft_id).first();
 if(!record||record.email!==env.MAIL_TEST_TO.trim().toLowerCase())return "not-eligible";
 if(record.state!=="pending")return record.state;
 // Reserve the shared rendering quota before generating any paid-pilot document.
 const now=Date.now();
 await db.prepare("CREATE TABLE IF NOT EXISTS bilingual_pdf_download_limit (slot INTEGER PRIMARY KEY CHECK(slot=1),last_request INTEGER NOT NULL)").run();
 const renderClaim=await db.prepare("INSERT INTO bilingual_pdf_download_limit(slot,last_request) VALUES(1,?) ON CONFLICT(slot) DO UPDATE SET last_request=excluded.last_request WHERE bilingual_pdf_download_limit.last_request<=?").bind(now,now-60000).run();
 if(Number(renderClaim.meta?.changes)!==1)return "render-rate-limited";
 const lang=/[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff]/u.test(record.name+" "+record.country+" "+record.message)?"ar":"en";
 let pdf;
 try{pdf=await humanityBrowserPDF(env,"bundle",lang,record)}
 catch{return "render-pending";}
 // Verify the provider again after rendering, before the irrevocable email claim.
 const fresh=await npLiveRequest(env,"payment/"+encodeURIComponent(row.payment_id));
 if(!fresh.ok||npSettlement(row,fresh.data)!=="eligible")return "payment-recheck-required";
 const claim=await db.prepare("UPDATE np_owner_pdf_outbox SET state='sending',updated_at=? WHERE payment_id=? AND order_id=? AND state='pending' AND EXISTS(SELECT 1 FROM np_owner_delivery_gate g WHERE g.payment_id=np_owner_pdf_outbox.payment_id AND g.order_id=np_owner_pdf_outbox.order_id AND g.state='eligible')").bind(Date.now(),row.payment_id,row.order_id).run();
 if(Number(claim.meta?.changes)!==1)return "already-claimed-or-held";
 let state="unknown",providerId=null;
 try{
  const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"humanity-owner-paid-pilot-"+row.payment_id},redirect:"manual",signal:AbortSignal.timeout(10000),body:JSON.stringify({from:sender,to:[env.MAIL_TEST_TO],subject:"The Book of Humanity - Owner paid pilot documents",text:"Private integration-test document: certificate, personal page and cover. Not for publication. This email is triggered by a matching payment status verified directly with the payment provider; it is not a commercial receipt.",attachments:[{filename:"Humanity-TEST-personal-bundle-"+lang+".pdf",content:pdf.content}]})});
  let body=null;try{body=await res.json()}catch{}
  if(res.ok&&typeof body?.id==="string"&&/^[a-zA-Z0-9-]{1,100}$/.test(body.id)){state="accepted";providerId=body.id}
  else if(res.status>=400&&res.status<500&&res.status!==408&&res.status!==429)state="review";
 }catch{}
 await db.prepare("UPDATE np_owner_pdf_outbox SET state=?,provider_id=?,updated_at=? WHERE payment_id=? AND state='sending'").bind(state,providerId,Date.now(),row.payment_id).run();
 return state;
}


// Bilingual print-layout samples, intentionally independent from payment and real customer data.
// Browser print uses native Unicode shaping. Not an automatic server-side PDF renderer.
function humanityPrintSample(kind,lang,record=null,commercial=false){
 if(commercial&&(!record||!uuidFormat.test(record.id)))throw new Error("invalid commercial document reference");
 const ar=lang==="ar";
 const t=(en,arabic)=>ar?arabic:en;
 const headings={certificate:t("Certificate of Participation","شهادة مشاركة"),page:t("A Message to Humanity","رسالة إلى البشرية"),cover:t("Your Personal Edition","إصدارك الشخصي")};
 const name=record?String(record.name):t("Noor Ahmad","نور أحمد"),country=record?String(record.country):t("Palestine","فلسطين");
 const message=record?String(record.message):t("Let our differences be a reason to understand one another, not a reason to turn away. May the next generation inherit a world where dignity, compassion and hope belong to everyone.","لتكن اختلافاتنا سبباً لفهم بعضنا بعضاً، لا سبباً للابتعاد. ليرث الجيل القادم عالماً تكون فيه الكرامة والرحمة والأمل حقاً لكل إنسان.");
 const title=headings[kind];
 const content=kind==="certificate"?'<div class="seal" aria-hidden="true">✦</div><h1>'+esc(title)+'</h1><p class="intro">'+esc(t("A personal place in a shared record of human voices.","مكان شخصي في سجل مشترك لأصوات البشر."))+'</p><h2 dir="auto">'+esc(name)+'</h2><p class="country" dir="auto">'+esc(country)+'</p><p class="copy">'+esc(commercial?t("This certificate acknowledges verified purchase of a personal participation page in the Founding Edition. Inclusion in the shared edition remains subject to the publication terms.","تثبت هذه الشهادة شراء صفحة مشاركة شخصية في الإصدار التأسيسي بعد تأكيد الدفع. ويظل إدراجها في الإصدار المشترك خاضعاً لشروط النشر."):t("This design sample illustrates the planned participation certificate for the Founding Edition. It does not certify an actual purchase or publication.","يوضح هذا النموذج تصميم شهادة المشاركة المخطط لها في الإصدار التأسيسي، ولا يثبت شراءً أو نشراً فعلياً."))+'</p>':kind==="page"?'<div class="seal" aria-hidden="true">✦</div><h1>'+esc(title)+'</h1><h2 dir="auto">'+esc(name)+'</h2><p class="country" dir="auto">'+esc(country)+'</p><div class="rule"></div><p class="message" dir="auto">'+esc(message)+'</p>':'<div class="seal" aria-hidden="true">✦</div><h1>'+esc(t("THE BOOK OF HUMANITY","كتاب البشرية"))+'</h1><p class="intro">'+esc(t("FOUNDING EDITION · 2026–2027","الإصدار التأسيسي · 2026–2027"))+'</p><div class="rule"></div><p class="country">'+esc(t("PERSONAL EDITION FOR","إصدار شخصي لـ"))+'</p><h2 dir="auto">'+esc(name)+'</h2><p class="country" dir="auto">'+esc(country)+'</p>';
 const links=["certificate","page","cover"].map(k=>'<a '+(k===kind?'aria-current="page" ':'')+'href="/document-preview?kind='+k+'&amp;lang='+lang+'">'+esc(headings[k])+'</a>').join("");
 const alt=ar?"en":"ar";
 return '<!doctype html><html lang="'+lang+'" dir="'+(ar?"rtl":"ltr")+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'+esc(title)+' | The Book of Humanity</title><style>'+
 ':root{color-scheme:light;--gold:#92703b;--ink:#142630;--paper:#fcf7e9}*{box-sizing:border-box}body{margin:0;background:#101923;color:#f8f2e5;font:16px/1.65 system-ui,sans-serif}.toolbar{max-width:794px;margin:auto;padding:18px}.toolbar h2{font-size:20px;margin:0}.toolbar p{font-size:14px;color:#d5d9df}.nav{display:flex;gap:8px;flex-wrap:wrap}.nav a{color:#f8f2e5;text-decoration:none;border:1px solid #bca16e;padding:7px 12px;border-radius:6px}.nav a[aria-current]{background:#e5ca91;color:#142630}.sheet{position:relative;isolation:isolate;width:210mm;min-height:297mm;max-width:calc(100vw - 20px);margin:0 auto 24px;background:var(--paper);color:var(--ink);padding:19mm 15mm 23mm;text-align:center;display:flex;flex-direction:column;border:1px solid #aa905d;overflow-wrap:anywhere}.sheet:before{content:"";position:absolute;inset:8mm;border:1.4px solid #a88a54;pointer-events:none;z-index:-1}.sheet:after{content:"";position:absolute;inset:10mm;border:1px solid #c9b48b;pointer-events:none;z-index:-1}.brand{font:700 12px/1.5 Georgia,serif;letter-spacing:2px;color:var(--gold)}.edition{font-size:11px;color:var(--gold);letter-spacing:1px}.content{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:13mm 0}.seal{font:50px/1 Georgia,serif;color:var(--gold);margin:0 0 12mm}h1,h2{font-family:Georgia,"Noto Naskh Arabic","Arial",serif;line-height:1.3;margin:0}h1{font-size:clamp(26px,5vw,44px);max-width:100%}.sheet h2{font-size:clamp(24px,4vw,36px);margin:8mm 0 0}.intro,.copy,.message{max-width:100%;margin:5mm auto;font-size:18px}.copy{max-width:55ch}.message{white-space:pre-wrap;text-align:start;line-height:1.9;max-width:55ch;font-size:21px;unicode-bidi:plaintext}.country{font-size:15px;color:var(--gold);margin:2mm 0}.rule{height:1px;width:65%;background:#bca16e;margin:6mm auto}.footer{font-size:11px;color:#6d542d}.mark{border-top:1px solid #bca16e;margin-top:4mm;padding-top:4mm;font-size:12px;font-weight:700}.cover{background:#152b35;color:#f5e8ca;--gold:#e5ca91}.cover .footer{color:#e5ca91}.cover h1{font-size:clamp(32px,6vw,55px)}.cover .seal{font-size:75px}.cover .content{padding-top:0}.sheet[lang=ar] .brand{letter-spacing:0}.sheet[lang=ar] h1,.sheet[lang=ar] h2{font-family:"Noto Naskh Arabic",Arial,sans-serif}.sheet[lang=ar] .message{font-family:"Noto Naskh Arabic",Arial,sans-serif}@media(max-width:700px){.sheet{min-height:135vw;padding:30px 22px 35px}.sheet:before{inset:9px}.sheet:after{inset:13px}.content{padding:30px 0}.seal{margin-bottom:16px}.intro,.copy,.message{font-size:16px}.sheet h2{margin-top:18px}.rule{margin:12px auto}}@page{size:A4;margin:0}@media print{html,body{margin:0;background:white}.toolbar{display:none}.sheet{width:210mm;height:297mm;min-height:297mm;max-width:none;margin:0;border:0;padding:19mm 15mm 23mm;print-color-adjust:exact;-webkit-print-color-adjust:exact;break-inside:avoid}.sheet:before{inset:8mm}.sheet:after{inset:10mm}.content{padding:13mm 0}.sheet h1{font-size:38px}.sheet h2{font-size:32px;margin-top:8mm}.intro,.copy{font-size:18px}.message{font-size:20px}.seal{margin-bottom:12mm}}'+
 '</style></head><body><header class="toolbar"><h2>'+esc(t("Document design preview","معاينة تصميم الوثائق"))+'</h2><p>'+esc(t("Sample data only. To create a local PDF, use your browser’s Print / Save as PDF option. No payment, publication or final document is issued.","بيانات نموذجية فقط. لإنشاء PDF محلي استخدم خيار الطباعة أو الحفظ بصيغة PDF في المتصفح. لا دفع أو نشر أو إصدار وثيقة نهائية."))+'</p><nav class="nav">'+links+'<a href="/document-preview?kind='+kind+'&amp;lang='+alt+'">'+esc(ar?"English":"العربية")+'</a></nav></header><main class="sheet '+(kind==="cover"?"cover":"")+'" lang="'+lang+'"><div class="brand">THE BOOK OF HUMANITY</div><div class="edition">FOUNDING EDITION · 2026–2027</div><div class="content">'+content+'</div><div class="footer">'+esc(t("One humanity. One hope. One future.","بشرية واحدة. أمل واحد. مستقبل واحد."))+'<div class="mark">'+esc(commercial?t("Order reference: ","مرجع الطلب: ")+record.id:t("DESIGN SAMPLE · NOT VALID FOR PUBLICATION","نموذج تصميم · غير صالح للنشر"))+'</div></div></main></body></html>';
}
function handleHumanityPrintPreview(request){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return new Response("Official domain required",{status:403});
 if(!["GET","HEAD"].includes(request.method))return new Response("Method not allowed",{status:405});
 const kind=url.searchParams.get("kind")||"certificate",lang=url.searchParams.get("lang")||"ar";
 if(!["certificate","page","cover"].includes(kind)||!["ar","en"].includes(lang))return new Response("Invalid preview selection",{status:400});
 return new Response(request.method==="HEAD"?null:humanityPrintSample(kind,lang),{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Frame-Options":"DENY","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"}});
}


// Real PDF rendering of the existing bilingual sample templates using Browser Run.
// Only the fixed synthetic sample is rendered in this owner test. No customer data.
function humanityPrintBundle(lang,record=null,commercial=false){
 if(!["ar","en"].includes(lang))throw new Error("selection");
 const kinds=["certificate","page","cover"];
 const pages=kinds.map(kind=>{
  const page=humanityPrintSample(kind,lang,record,commercial).match(/<main class="sheet [^"]*" lang="[^"]*">[\s\S]*?<\/main>/);
  if(!page)throw new Error("layout");
  return page[0];
 });
 return humanityPrintSample("certificate",lang,record,commercial)
  .replace(/<header class="toolbar">[\s\S]*?<\/header>/,"")
  .replace(/<main class="sheet [^"]*" lang="[^"]*">[\s\S]*?<\/main>/,()=>pages.join(""))
  .replace("</style>","@media print{.sheet{break-after:page;page-break-after:always}.sheet:last-child{break-after:auto;page-break-after:auto}.sheet .message{font-size:17px;line-height:1.65}.sheet h2{font-size:27px;overflow-wrap:anywhere;max-width:100%}.sheet .country{max-width:100%;overflow-wrap:anywhere}.sheet .content{min-height:0;padding:8mm 0}} </style>");
}
async function humanityBrowserPDF(env,kind,lang,record=null,commercial=false){
 if(!env.BROWSER||typeof env.BROWSER.quickAction!=="function")throw new Error("browser-binding");
 if(!["certificate","page","cover","bundle"].includes(kind)||!["ar","en"].includes(lang))throw new Error("selection");
 const html=kind==="bundle"?humanityPrintBundle(lang,record,commercial):humanityPrintSample(kind,lang,record,commercial).replace(/<header class="toolbar">[\s\S]*?<\/header>/,"");
 const response=await env.BROWSER.quickAction("pdf",{html,pdfOptions:{format:"a4",printBackground:true,preferCSSPageSize:true,displayHeaderFooter:false,margin:{top:"0",bottom:"0",left:"0",right:"0"}},rejectResourceTypes:["image","media","font","script","stylesheet"]});
 if(!response.ok){const e=new Error("render-http-"+response.status);const delay=response.headers.get("Retry-After");if(delay&&/^\d{1,6}$/.test(delay))e.retryAfter=Number(delay);throw e;}
 const bytes=new Uint8Array(await response.arrayBuffer());
 if(bytes.length<1024||bytes.length>4000000||String.fromCharCode(...bytes.slice(0,5))!=="%PDF-")throw new Error("invalid-pdf");
 let raw="";for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return {content:btoa(raw),size:bytes.length};
}
function humanityPDFRenderForm(env,message="",status=200,draft=""){
 return pilotPage('<h2>اختبار PDF العربي والإنجليزي</h2><p>إنشاء ملف PDF واحد يضم الشهادة والصفحة والغلاف (ثلاث صفحات A4) في طلب طباعة واحد وإرساله إلى بريد المشروع فقط. لا تستخدم هذه التجربة بيانات مشترين أو مدفوعات.</p><p>ربط محرك الطباعة: '+(env.BROWSER?'موجود':'غير موجود')+'</p><p>'+esc(message)+'</p><form method="post" action="/document-pdf-test">'+ownerField+'<label>لغة النموذج<select name="lang" style="display:block;width:100%;padding:10px"><option value="ar">العربية</option><option value="en">English</option></select></label><label>رقم مسودة موثقة (اختياري للتخصيص)<input name="draft" dir="ltr" maxlength="36" value="'+esc(uuidFormat.test(draft)?draft:"")+'"></label><button name="action" value="download">تنزيل PDF مباشرة (بدون بريد)</button><p></p><button name="action" value="email">إرسال PDF إلى بريد المشروع</button><p></p><button name="action" value="retry-email">إعادة اختبار الإرسال بعد إصلاح التوافق (مرة واحدة)</button></form><p>إرسال واحد لكل لغة. لا تُعاد محاولة البريد تلقائياً عند عدم وضوح النتيجة. التنزيل مستقل عن الإرسال.</p>',status);
}
async function handleHumanityPDFRenderTest(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return npIPNReply(403,"Official domain required");
 if(request.method==="GET")return humanityPDFRenderForm(env,"",200,url.searchParams.get("draft")||"");
 if(request.method!=="POST")return humanityPDFRenderForm(env,"طريقة غير مسموحة.",405);
 const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
 if(site==="cross-site"||(origin!==url.origin&&!((origin===null||origin==="null")&&site==="same-origin")))return humanityPDFRenderForm(env,"افتح الصفحة مباشرة.",403);
 if(!env.DB||!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24||!env.BROWSER)return humanityPDFRenderForm(env,"إعدادات محرك الطباعة غير مكتملة.",503);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return humanityPDFRenderForm(env,"رمز المالك غير صحيح.",403);
 const lang=form.get("lang");
 if(!["ar","en"].includes(lang))return humanityPDFRenderForm(env,"لغة غير صالحة.",400);
 const db=env.DB,id="humanity-print-v1-"+lang;
 if(form.get("action")==="download")return humanityPDFDownload(env,lang,String(form.get("draft")||"").trim());
 if(String(form.get("draft")||"").trim())return humanityPersonalMailTest(env,lang,String(form.get("draft")||"").trim(),form.get("action")==="retry-email");
 if(form.get("action")==="retry-email")return humanityPDFRenderForm(env,"إعادة الاختبار تتطلب مسودة موثقة.",400);
 if(!env.RESEND_API_KEY||!env.MAIL_TEST_TO)return humanityPDFRenderForm(env,"إعدادات البريد غير مكتملة.",503);
 try{
  await db.prepare("CREATE TABLE IF NOT EXISTS bilingual_pdf_test (id TEXT PRIMARY KEY,state TEXT NOT NULL CHECK(state IN ('rendering','render_error','sending','accepted','review','unknown')),updated_at INTEGER NOT NULL,provider_id TEXT)").run();
  const claim=await db.prepare("INSERT INTO bilingual_pdf_test(id,state,updated_at) VALUES(?,'rendering',?) ON CONFLICT(id) DO UPDATE SET state='rendering',updated_at=excluded.updated_at WHERE bilingual_pdf_test.state='render_error'").bind(id,Date.now()).run();
  if(Number(claim.meta?.changes)!==1){
   const old=await db.prepare("SELECT state FROM bilingual_pdf_test WHERE id=?").bind(id).first();
   return humanityPDFRenderForm(env,"سبق طلب إنشاء الوثائق لهذه اللغة. الحالة: "+(old?.state||"unknown")+". راجع البريد قبل إعادة أي إرسال.");
  }
  const attachments=[],sizes=[];
  try{
   const pdf=await humanityBrowserPDF(env,"bundle",lang);
   attachments.push({filename:"Humanity-SAMPLE-bundle-"+lang+".pdf",content:pdf.content});
   sizes.push(pdf.size);
  }catch(e){
   await db.prepare("UPDATE bilingual_pdf_test SET state='render_error',updated_at=? WHERE id=? AND state='rendering'").bind(Date.now(),id).run();
   const message=e?.message==="render-http-429"?"حد Cloudflare للطباعة (429). "+(e.retryAfter?"مدة إعادة المحاولة الموصى بها: "+e.retryAfter+" ثانية. ":"")+"قد يكون الحد اليومي قد نفد أيضاً.":/^render-http-\d{3}$/.test(e?.message||"")?e.message:"renderer unavailable or invalid PDF";
   return humanityPDFRenderForm(env,"لم يكتمل إنشاء PDF: "+message+". لم يُرسل بريد.",502);
  }
  const sendClaim=await db.prepare("UPDATE bilingual_pdf_test SET state='sending',updated_at=? WHERE id=? AND state='rendering'").bind(Date.now(),id).run();
  if(Number(sendClaim.meta?.changes)!==1)return humanityPDFRenderForm(env,"لم يتأكد حجز الإرسال.",409);
  let state="unknown",providerId=null;
  try{
   const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":id},redirect:"manual",signal:AbortSignal.timeout(10000),body:JSON.stringify({from:sender,to:[env.MAIL_TEST_TO],subject:"The Book of Humanity - A4 "+lang.toUpperCase()+" design PDF samples",text:"One PDF containing three private design samples (certificate, personal page, cover). Synthetic data only. Not a purchase or final publication. Please inspect layout and language rendering.",attachments})});
   let data=null;try{data=await res.json()}catch{}
   if(res.ok&&typeof data?.id==="string"&&/^[a-zA-Z0-9-]{1,100}$/.test(data.id)){state="accepted";providerId=data.id}
   else if(res.status>=400&&res.status<500&&res.status!==408&&res.status!==429)state="review";
  }catch{}
  await db.prepare("UPDATE bilingual_pdf_test SET state=?,provider_id=?,updated_at=? WHERE id=? AND state='sending'").bind(state,providerId,Date.now(),id).run();
  return humanityPDFRenderForm(env,"تم توليد ملف PDF مجمع ("+sizes.map(x=>Math.ceil(x/1024)+" KB").join("، ")+"). حالة الإرسال: "+state+". افحص المرفقات للتأكد من ظهور الحروف والتصميم. لم تُربط هذه الخدمة بالتسليم المدفوع بعد.",state==="accepted"?200:502);
 }catch{return humanityPDFRenderForm(env,"تعذر إكمال الاختبار. راجع السجل قبل إعادة الإرسال.",503)}
}


// One-time, owner-only English PDF delivery rehearsal. No customer data or payment.
// Triggered by the existing cron after deployment, never from a public endpoint.
// A durable claim is made before external side effects. Unknown results are not retried.
async function humanityEnglishLaunchRehearsal(env){
 if(!env.DB||!env.BROWSER||!env.RESEND_API_KEY||!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24||!env.MAIL_TEST_TO)return "configuration";
 const db=env.DB,id="launch-owner-en-v9",now=Date.now(),to=String(env.MAIL_TEST_TO).trim().toLowerCase();
 if(!/^[^\s@<>]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(to)||to.length>254)return "configuration";
 await db.prepare("CREATE TABLE IF NOT EXISTS launch_owner_rehearsal_v4(id TEXT PRIMARY KEY,state TEXT NOT NULL CHECK(state IN ('rendering','render_error','sending','accepted','review','unknown')),diagnostic TEXT NOT NULL,updated_at INTEGER NOT NULL,provider_id TEXT)").run();
 const prior=await db.prepare("SELECT state FROM launch_owner_rehearsal_v4 WHERE id=?").bind("launch-owner-en-v4").first();
 if(prior?.state==="accepted"||prior?.state==="sending"||prior?.state==="rendering")return "previous-rehearsal";
 const claim=await db.prepare("INSERT OR IGNORE INTO launch_owner_rehearsal_v4(id,state,diagnostic,updated_at) VALUES(?,'rendering','not-sent',?)").bind(id,now).run();
 if(Number(claim.meta?.changes)!==1)return "already-claimed";
 let pdf;
 try{pdf=await humanityBrowserPDF(env,"bundle","en");}
 catch(e){await db.prepare("UPDATE launch_owner_rehearsal_v4 SET state='render_error',diagnostic=?,updated_at=? WHERE id=? AND state='rendering'").bind(/^render-http-\d{3}$/.test(e?.message||"")?e.message:"render-failed",Date.now(),id).run();return "render_error";}
 const sending=await db.prepare("UPDATE launch_owner_rehearsal_v4 SET state='sending',diagnostic='request-started',updated_at=? WHERE id=? AND state='rendering'").bind(Date.now(),id).run();
 if(Number(sending.meta?.changes)!==1)return "held";
 let state="unknown",diagnostic="network-error",providerId=null;
 try{
  const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":id},redirect:"manual",signal:AbortSignal.timeout(20000),body:JSON.stringify({from:sender,to:[to],subject:"The Book of Humanity - English launch document rehearsal (diagnostic v9)",text:"Private owner-only English sample. Certificate, page and cover. Synthetic data; no purchase or payment. This is a separate, one-time owner-only diagnostic after the earlier unconfirmed test.",attachments:[{filename:"Humanity-TEST-launch-en-v9.pdf",content:pdf.content}]})});
  diagnostic="HTTP "+res.status;
  let data=null;try{data=await res.json()}catch{diagnostic+=" invalid-response";}
  if(res.ok&&typeof data?.id==="string"&&/^[a-zA-Z0-9-]{1,100}$/.test(data.id)){state="accepted";providerId=data.id;}
  else if(res.status>=400&&res.status<500&&res.status!==408&&res.status!==429)state="review";
  else if(res.ok)diagnostic+=" missing-confirmation";
 }catch(e){diagnostic=e?.name==="TimeoutError"||e?.name==="AbortError"?"request-timeout":e?.name==="TypeError"?"network-type-error":e?.name==="RangeError"?"request-range-error":"network-error";}
 await db.prepare("UPDATE launch_owner_rehearsal_v4 SET state=?,diagnostic=?,provider_id=?,updated_at=? WHERE id=? AND state='sending'").bind(state,diagnostic,providerId,Date.now(),id).run();
 return state;
}

async function humanityPDFDownload(env,lang,draft=""){
 try{
  const now=Date.now(),db=env.DB;
  let record=null;
  if(draft){
   if(!uuidFormat.test(draft)||!env.MAIL_TEST_TO)return humanityPDFRenderForm(env,"مسودة غير صالحة.",400);
   record=await db.prepare("SELECT name,country,message FROM registration_demo_drafts WHERE id=? AND email=? AND status=\'verified_test_draft\' AND amount_microusd=10000000").bind(draft,env.MAIL_TEST_TO.trim().toLowerCase()).first();
   if(!record)return humanityPDFRenderForm(env,"لم توجد مسودة اختبار موثقة لبريد المالك.",404);
  }
  // One rendering request per minute for this independent owner-only route.
  await db.prepare("CREATE TABLE IF NOT EXISTS bilingual_pdf_download_limit (slot INTEGER PRIMARY KEY CHECK(slot=1),last_request INTEGER NOT NULL)").run();
  const claim=await db.prepare("INSERT INTO bilingual_pdf_download_limit(slot,last_request) VALUES(1,?) ON CONFLICT(slot) DO UPDATE SET last_request=excluded.last_request WHERE bilingual_pdf_download_limit.last_request<=?").bind(now,now-60000).run();
  if(Number(claim.meta?.changes)!==1)return humanityPDFRenderForm(env,"تم طلب التنزيل مؤخراً. لا تكرر الطلب خلال دقيقة.",429);
  const pdf=await humanityBrowserPDF(env,"bundle",lang,record);
  const binary=atob(pdf.content),bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  return new Response(bytes,{headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="Humanity-TEST-'+(record?"personal":"sample")+'-bundle-'+lang+'.pdf"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer"}});
 }catch(e){
  return humanityPDFRenderForm(env,e?.message==="render-http-429"?"بلغت خدمة الطباعة حد الطلبات. لا تكرر التنزيل فوراً.":"تعذر إنشاء الملف للتنزيل. لم يُرسل بريد.",502);
 }
}


async function humanityPersonalMailTest(env,lang,draft,retry=false){
 if(!uuidFormat.test(draft)||!env.MAIL_TEST_TO||!env.RESEND_API_KEY)return humanityPDFRenderForm(env,"المسودة أو إعدادات البريد غير صالحة.",400,draft);
 const db=env.DB,id="humanity-personal-mail-v1-"+draft+"-"+lang;
 const answer=(m,code=200)=>humanityPDFRenderForm(env,m,code,draft);
 try{
  const record=await db.prepare("SELECT name,country,message FROM registration_demo_drafts WHERE id=? AND email=? AND status='verified_test_draft' AND amount_microusd=10000000").bind(draft,env.MAIL_TEST_TO.trim().toLowerCase()).first();
  if(!record)return answer("لا توجد مسودة اختبار موثقة لبريد المالك.",404);
  await db.batch([
   db.prepare("CREATE TABLE IF NOT EXISTS personal_pdf_mail_test(id TEXT PRIMARY KEY,state TEXT NOT NULL CHECK(state IN ('rendering','render_error','sending','accepted','review','unknown')),diagnostic TEXT NOT NULL,updated_at INTEGER NOT NULL,provider_id TEXT)"),
   db.prepare("CREATE TABLE IF NOT EXISTS personal_pdf_mail_retry(id TEXT PRIMARY KEY,created_at INTEGER NOT NULL)"),
   db.prepare("CREATE TABLE IF NOT EXISTS bilingual_pdf_download_limit(slot INTEGER PRIMARY KEY CHECK(slot=1),last_request INTEGER NOT NULL)")
  ]);
  const old=await db.prepare("SELECT state,diagnostic,updated_at FROM personal_pdf_mail_test WHERE id=?").bind(id).first();
  const allowedRetry=retry&&old?.state==="unknown"&&old.diagnostic==="network-error"&&old.updated_at>=Date.now()-3600000;
  if(retry&&!allowedRetry)return answer("لا توجد محاولة متوافقة مع إعادة الاختبار الآمنة.",409);
  if(old&&old.state!=="render_error"&&!allowedRetry)return answer("حالة محاولة الإرسال السابقة: "+old.state+" | "+old.diagnostic+". لا إعادة إرسال تلقائية.");
  const now=Date.now();
  const limit=await db.prepare("INSERT INTO bilingual_pdf_download_limit(slot,last_request) VALUES(1,?) ON CONFLICT(slot) DO UPDATE SET last_request=excluded.last_request WHERE bilingual_pdf_download_limit.last_request<=?").bind(now,now-60000).run();
  if(Number(limit.meta?.changes)!==1)return answer("تم استخدام محرك الطباعة خلال الدقيقة السابقة. لا يُرسل بريد.",429);
  let claim;
  if(allowedRetry){
   const once=await db.prepare("INSERT OR IGNORE INTO personal_pdf_mail_retry(id,created_at) VALUES(?,?)").bind(id,now).run();
   if(Number(once.meta?.changes)!==1)return answer("سبق استخدام إعادة الاختبار الوحيدة.",409);
   claim=await db.prepare("UPDATE personal_pdf_mail_test SET state='rendering',diagnostic='not-sent',updated_at=? WHERE id=? AND state='unknown' AND diagnostic='network-error' AND updated_at=?").bind(now,id,old.updated_at).run();
  }else claim=await db.prepare("INSERT INTO personal_pdf_mail_test(id,state,diagnostic,updated_at) VALUES(?,'rendering','not-sent',?) ON CONFLICT(id) DO UPDATE SET state='rendering',diagnostic='not-sent',updated_at=excluded.updated_at WHERE personal_pdf_mail_test.state='render_error'").bind(id,now).run();
  if(Number(claim.meta?.changes)!==1)return answer("المحاولة محجوزة بالفعل.",409);
  let pdf;
  try{pdf=await humanityBrowserPDF(env,"bundle",lang,record)}
  catch(e){
   const why=/^render-http-\d{3}$/.test(e?.message||"")?e.message:"render-failed";
   await db.prepare("UPDATE personal_pdf_mail_test SET state='render_error',diagnostic=?,updated_at=? WHERE id=? AND state='rendering'").bind(why,Date.now(),id).run();
   return answer("لم يكتمل توليد الملف: "+why+". لم يُرسل بريد.",502);
  }
  const send=await db.prepare("UPDATE personal_pdf_mail_test SET state='sending',diagnostic='request-started',updated_at=? WHERE id=? AND state='rendering'").bind(Date.now(),id).run();
  if(Number(send.meta?.changes)!==1)return answer("تعذر حجز الإرسال.",409);
  let state="unknown",diagnostic="network-error",providerId=null;
  try{
   const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":id},redirect:"manual",signal:AbortSignal.timeout(20000),body:JSON.stringify({from:sender,to:[env.MAIL_TEST_TO],subject:"The Book of Humanity - Private personalized PDF test",text:"Owner-only personalized registration document test. No purchase, payment or publication. The attached PDF contains a certificate, personal page and cover.",attachments:[{filename:"Humanity-TEST-personal-"+lang+".pdf",content:pdf.content}]})});
   diagnostic="HTTP "+res.status;
   let data=null;try{data=await res.json()}catch{diagnostic+=" invalid-response"}
   if(res.ok&&typeof data?.id==="string"&&/^[a-zA-Z0-9-]{1,100}$/.test(data.id)){state="accepted";providerId=data.id}
   else if(res.status>=400&&res.status<500&&res.status!==408&&res.status!==429)state="review";
   else if(res.ok)diagnostic+=" missing-confirmation";
  }catch(e){diagnostic=e?.name==="TimeoutError"||e?.name==="AbortError"?"request-timeout":"network-error";}
  await db.prepare("UPDATE personal_pdf_mail_test SET state=?,diagnostic=?,provider_id=?,updated_at=? WHERE id=? AND state='sending'").bind(state,diagnostic,providerId,Date.now(),id).run();
  return answer("حجم الملف "+Math.ceil(pdf.size/1024)+" KB | البريد: "+state+" | "+diagnostic+". "+(state==="accepted"?"تم قبول الإرسال لدى المزود؛ افحص الوارد.":"لم يتأكد التسليم؛ لا تعاود الإرسال."),state==="accepted"?200:502);
 }catch{return answer("تعذر إكمال المحاولة. راجع الحالة قبل إعادة الطلب.",503)}
}


// Commercial registration interface, intentionally read-only until merchant and terms approval.
// No form submission, external script, tracking, storage, payment address or customer data.
function humanityCommercialPreview(request){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return new Response("Official domain required",{status:403});
 if(!["GET","HEAD"].includes(request.method))return new Response("Registration and payment are closed",{status:503,headers:{"Cache-Control":"no-store","Allow":"GET, HEAD"}});
 const lang=url.searchParams.get("lang")==="ar"?"ar":"en",ar=lang==="ar",t=(en,a)=>esc(ar?a:en);
 const options=[["ar","العربية"],["en","English"]].map(([k,v])=>'<a href="/register?lang='+k+'" '+(k===lang?'aria-current="page"':'')+'>'+esc(v)+'</a>').join(" ");
 const rules=[
 ["Digital product","منتج رقمي","The planned 34-day campaign price starts at 10 USDT on day 1 and increases by 1 USDT each day, reaching 43 USDT on day 34 (TRON / TRC20). A verified purchase is intended to include a printable personal page and participation certificate, plus a personalized cover and access to the shared digital edition. It is not a donation, investment or physical book.","يبدأ سعر الحملة المخطط لها من 10 USDT في اليوم الأول، ويزداد بمقدار 1 USDT يومياً حتى 43 USDT في اليوم الرابع والثلاثين (TRON / TRC20). يشمل الشراء المؤكد وفق الخطة صفحة شخصية قابلة للطباعة وشهادة مشاركة وغلافاً شخصياً والوصول إلى الإصدار الرقمي المشترك. ليس تبرعاً أو استثماراً أو كتاباً ورقياً."],
 ["One original and auction","النسخة الأصلية والمزاد","The project plans to assemble approved contributions into one designated original digital master and offer it at auction. All auction proceeds belong to the project; participants receive no ownership, royalties, financial returns or share of proceeds. Participant digital access and personal documents are not additional originals. No sale or sale price is guaranteed.","يخطط المشروع لجمع المشاركات المعتمدة في نسخة رقمية أصلية مرجعية واحدة وطرحها للبيع في مزاد. تعود حصيلة المزاد للمشروع ولا تمنح المشاركة ملكية أو حقوق عوائد أو أرباحاً مالية أو حصة من الحصيلة. لا يُعد الوصول الرقمي والوثائق الشخصية نسخاً أصلية إضافية. لا يوجد ضمان لإتمام البيع أو سعره."],
 ["Delivery and release","التسليم والإصدار","Personal documents are intended to be available after verified payment. The shared edition release date will be confirmed after the campaign launch date and duration are set. Final delivery deadlines, access period and remedies for delays must be published before sales.","يُخطط لإتاحة الوثائق الشخصية بعد تأكيد الدفع. سيُحدد موعد الإصدار المشترك بعد تثبيت موعد انطلاق الحملة ومدتها. يجب نشر مواعيد التسليم النهائية ومدة الوصول وآلية معالجة التأخير قبل البيع."],
 ["Publication permission","إذن النشر","Participants must have the right to submit their text and any optional image. They must explicitly approve publication of the chosen display name, country and message. The planned permission is non-exclusive and limited to preparing and distributing the edition. Marketing reuse requires separate permission.","يجب أن يمتلك المشارك حق تقديم النص وأي صورة اختيارية. ويجب الموافقة صراحة على نشر اسم العرض والدولة والرسالة. الإذن المخطط غير حصري ومحدود بإعداد الإصدار وتوزيعه. الاستخدام التسويقي يحتاج إلى إذن منفصل."],
 ["Content standards","ضوابط المحتوى","The planned edition will not accept unlawful content, threats, harassment, private information about others, or copyright violations. Procedures for moderation, corrections, rejected submissions and any associated refunds must be finalized before checkout.","لا يقبل الإصدار المخطط محتوى غير قانوني أو تهديدات أو مضايقات أو معلومات خاصة بالآخرين أو انتهاكات لحقوق النشر. يجب استكمال إجراءات المراجعة والتصحيح والطلبات المرفوضة وأي استرداد مرتبط بها قبل الدفع."],
 ["Privacy and payment","الخصوصية والدفع","This preview does not transmit or save registration fields. The planned service will use email to verify identity of the email account and deliver documents; email is not intended for publication. Blockchain transactions may be public and wallet providers may charge separate fees. Final privacy, retention and refund policies, merchant identity and complaint contact details must be confirmed before opening.","لا ترسل هذه المعاينة حقول التسجيل ولا تحفظها في خادمنا. ستستخدم الخدمة المخطط لها البريد للتحقق من ملكية البريد وتسليم الوثائق، ولا يُقصد نشره. قد تكون معاملات البلوكشين علنية وقد تفرض المحافظ رسوماً منفصلة. يجب تأكيد سياسة الخصوصية والاحتفاظ والاسترداد وهوية التاجر وبيانات الشكاوى قبل الافتتاح."]
 ];
 const rulesHTML=rules.map(r=>'<details><summary>'+t(r[0],r[1])+'</summary><p>'+t(r[2],r[3])+'</p></details>').join("");
 const html='<!doctype html><html lang="'+lang+'" dir="'+(ar?"rtl":"ltr")+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'+t("Join the Founding Edition","شارك في الإصدار التأسيسي")+' | The Book of Humanity</title><style>'+
 ':root{color-scheme:dark;--gold:#e5ca91;--bg:#10151e;--panel:#19232f;--muted:#c2cbd5}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:#f9f3e5;font:16px/1.7 system-ui,sans-serif}main{max-width:1060px;margin:auto;padding:24px}a{color:var(--gold)}header{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;border-bottom:1px solid #ad915b55;padding-bottom:16px}header strong{letter-spacing:1px;font-size:13px}h1,h2{line-height:1.3;color:var(--gold)}h1{font-size:clamp(30px,5vw,52px);margin:22px 0 8px}h2{font-size:23px}p{color:var(--muted)}.warning{border:1px solid #bca16e;border-radius:10px;padding:13px;color:var(--gold)}.grid{display:grid;grid-template-columns:1.25fr .75fr;gap:20px;align-items:start;margin-top:25px}.panel{border:1px solid #415064;border-radius:14px;background:var(--panel);padding:24px}.panel h2{margin-top:0}label{display:block;margin:14px 0 5px}input:not([type=checkbox]),textarea,select{display:block;width:100%;padding:11px;border:1px solid #607080;border-radius:7px;background:var(--bg);color:#fff;font:inherit}textarea{min-height:120px;resize:vertical}.checks label{display:flex;align-items:flex-start;gap:9px;font-size:14px;color:#dce1e7}.checks input{flex:none;margin-top:8px}button{width:100%;padding:14px;border:0;border-radius:8px;font:700 16px system-ui;background:var(--gold);color:var(--bg);opacity:.55;cursor:not-allowed;margin-top:15px}.price{font:56px Georgia,serif;color:var(--gold);margin:10px 0}.price span{font:18px system-ui}.step{font-size:13px;color:var(--gold);letter-spacing:1px}.terms{margin-top:24px}details{border-bottom:1px solid #465365;padding:12px 0}summary{cursor:pointer;font-weight:650}details p{margin:8px 0}footer{margin-top:24px;border-top:1px solid #465365;padding-top:15px;font-size:13px}small{color:var(--muted)}@media(max-width:720px){main{padding:16px}.grid{grid-template-columns:1fr}.panel{padding:18px}}'+
 '</style></head><body><main><header><strong>THE BOOK OF HUMANITY</strong><nav>'+options+' · <a href="/">'+t("Home","الرئيسية")+'</a></nav></header><h1>'+t("Your place in the Book of Humanity","مكانك في كتاب البشرية")+'</h1><p>'+t("One person. One message. One shared human story.","إنسان واحد. رسالة واحدة. حكاية بشرية مشتركة.")+'</p><p class="warning">'+t("Registration interface preview only. Sales are closed. Do not enter real personal information or send any funds.","معاينة واجهة التسجيل فقط. المبيعات مغلقة. لا تدخل معلومات شخصية حقيقية ولا ترسل أي أموال.")+'</p><div class="grid"><section class="panel"><div class="step">'+t("STEP 1 / 3 · REGISTRATION","الخطوة 1 / 3 · التسجيل")+'</div><h2>'+t("Create your page","أنشئ صفحتك")+'</h2><fieldset disabled style="border:0;margin:0;padding:0;min-width:0"><label for="name">'+t("Display name or nickname","اسم العرض أو الاسم المستعار")+'</label><input id="name" maxlength="100" autocomplete="off" placeholder="'+t("Sample name","اسم تجريبي")+'"><label for="country">'+t("Country","الدولة")+'</label><input id="country" maxlength="80" autocomplete="off"><label for="message">'+t("Your message to humanity (500 characters)","رسالتك للبشرية (500 حرف)")+'</label><textarea id="message" maxlength="500"></textarea><label for="email">'+t("Email address — not published","البريد الإلكتروني — لا ينشر")+'</label><input id="email" type="email" maxlength="254" autocomplete="off" dir="ltr"><label for="language">'+t("Document language","لغة الوثائق")+'</label><select id="language"><option>English</option><option>العربية</option></select><div class="checks"><label><input type="checkbox">'+t("I confirm I have the right to share this content and agree to publish my selected display name, country and message under the final publication terms.","أؤكد امتلاكي حق مشاركة المحتوى وأوافق على نشر اسم العرض والدولة والرسالة وفق شروط النشر النهائية.")+'</label><label><input type="checkbox">'+t("I accept the final purchase and privacy terms when published.","أوافق على شروط الشراء والخصوصية النهائية عند نشرها.")+'</label></div><button type="button">'+t("Verify email — not yet available","تحقق من البريد — غير متاح بعد")+'</button></fieldset><small>'+t("All fields are disabled. Nothing is collected by this interface.","الحقول معطلة. لا تجمع هذه الواجهة أي بيانات.")+'</small></section><aside class="panel"><div class="step">'+t("ORDER SUMMARY","ملخص الطلب")+'</div><div class="price" dir="ltr">10–43 <span>USDT</span></div><p>'+t("Day 1: 10 USDT · Day 34: 43 USDT · TRC20","اليوم الأول: 10 USDT · اليوم الرابع والثلاثون: 43 USDT · TRC20")+'</p><p>'+t("Personal certificate + printable page + personalized cover + shared digital edition.","شهادة شخصية + صفحة قابلة للطباعة + غلاف شخصي + الإصدار الرقمي المشترك.")+'</p><hr><p>'+t("Step 2: Verify email. Step 3: View a unique invoice after the commercial service opens.","الخطوة 2: تحقق البريد. الخطوة 3: عرض فاتورة مستقلة بعد افتتاح الخدمة التجارية.")+'</p><small>'+t("Payment and network fees are not yet finalized. No payment address is displayed.","رسوم الدفع والشبكة غير نهائية بعد. لا يظهر عنوان للدفع.")+'</small></aside></div><section class="panel terms" id="terms"><h2>'+t("Draft participation terms","مسودة شروط المشاركة")+'</h2><p class="warning">'+t("For review only. These are not operative sales terms. Final policies, merchant identity, eligibility and refund rules require approval before purchase.","للمراجعة فقط. ليست شروط بيع نافذة. تتطلب السياسات النهائية وهوية التاجر والأهلية وقواعد الاسترداد اعتماداً قبل الشراء.")+'</p>'+rulesHTML+'</section><footer><a href="mailto:support@onehumanitybook.com">support@onehumanitybook.com</a><p>'+t("Founding Edition 2026–2027 · Preview only","الإصدار التأسيسي 2026–2027 · معاينة فقط")+'</p></footer></main></body></html>';
 return new Response(request.method==="HEAD"?null:html,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"}});
}


// Isolated future commercial registration backend. Disabled until explicit approval.
// No invoices, payment collection or publication are possible in this module.
function humanityRegistrationApproved(env){
 // Temporary hard stop: legacy fixed-price registration must not be used with the adopted daily pricing model.
 return false;
}
function humanityLegacyRegistrationConfigured(env){
 return env.HUMANITY_REGISTRATION_OPEN==="approved-registration-only"&&/^[a-zA-Z0-9._-]{1,64}$/.test(String(env.HUMANITY_TERMS_VERSION||""))&&String(env.HUMANITY_REGISTRATION_SECRET||"").length>=32&&[env.HUMANITY_FINAL_TERMS_AR,env.HUMANITY_FINAL_TERMS_EN].every(v=>typeof v==="string"&&v.trim().length>=300&&v.length<=24000);
}
function humanityRegistrationJSON(body,status=200,cookie="",ttl=900){
 const headers=new Headers({"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow"});
 if(cookie)headers.set("Set-Cookie","__Host-humanity_commercial="+cookie+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age="+Math.min(7200,Math.max(0,Math.floor(ttl))));
 return new Response(JSON.stringify(body),{status,headers});
}
function humanityCommercialFields(form,terms){
 const name=String(form.get("name")||"").trim(),country=String(form.get("country")||"").trim(),message=String(form.get("message")||"").trim(),email=String(form.get("email")||"").trim().toLowerCase(),lang=form.get("lang");
 if(!name||name.length>100||!country||country.length>80||!message||message.length>500||email.length>254||!/^[^\s@<>]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)||!["ar","en"].includes(lang)||form.get("publication")!=="yes"||form.get("terms")!=="yes"||form.get("terms_version")!==terms)return null;
 if(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(name+country)||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(message))return null;
 return {name,country,message,email,lang,terms};
}
async function humanityCommercialSchema(db){
 await db.batch([
  db.prepare("CREATE TABLE IF NOT EXISTS commercial_reg_sessions_v1(session_hash TEXT PRIMARY KEY,draft_id TEXT NOT NULL UNIQUE,email TEXT NOT NULL,name TEXT NOT NULL,country TEXT NOT NULL,message TEXT NOT NULL,lang TEXT NOT NULL CHECK(lang IN ('ar','en')),terms_version TEXT NOT NULL,consent_at INTEGER NOT NULL,ip_hash TEXT NOT NULL,otp_hash TEXT NOT NULL,expires_at INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,state TEXT NOT NULL CHECK(state IN ('sending','sent','failed','verified')),verified_at INTEGER)"),
  db.prepare("CREATE INDEX IF NOT EXISTS commercial_reg_email_time_v1 ON commercial_reg_sessions_v1(email,consent_at)"),
  db.prepare("CREATE INDEX IF NOT EXISTS commercial_reg_ip_time_v1 ON commercial_reg_sessions_v1(ip_hash,consent_at)"),
  db.prepare("CREATE TABLE IF NOT EXISTS commercial_reg_drafts_v1(id TEXT PRIMARY KEY,session_hash TEXT NOT NULL UNIQUE,email TEXT NOT NULL,name TEXT NOT NULL,country TEXT NOT NULL,message TEXT NOT NULL,lang TEXT NOT NULL CHECK(lang IN ('ar','en')),terms_version TEXT NOT NULL,consent_at INTEGER NOT NULL,verified_at INTEGER NOT NULL,amount_microusd INTEGER NOT NULL CHECK(amount_microusd=10000000),status TEXT NOT NULL CHECK(status='awaiting_checkout'))")
 ]);
}
async function handleHumanityCommercialRegistration(request,env,action){
 const reply=humanityRegistrationJSON,url=new URL(request.url);
 if(url.hostname!==officialHost)return reply({error:"official-domain-required"},403);
 if(!humanityRegistrationApproved(env))return reply({error:"registration-closed"},503);
 if(request.method!=="POST")return reply({error:"method-not-allowed"},405);
 if(request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site")return reply({error:"origin"},403);
 if(!env.DB||!env.RESEND_API_KEY||!env.TURNSTILE_SECRET_KEY)return reply({error:"configuration"},503);
 const form=await smallForm(request);
 if(!form)return reply({error:"invalid-form"},400);
 const check=await verifyTurnstile(request,env,form.get("cf-turnstile-response")||"",action==="start"?"commercial_start":"commercial_verify");
 if(!check.ok)return reply({error:"challenge"},403);
 const db=env.DB,now=Math.floor(Date.now()/1000),secret=env.HUMANITY_REGISTRATION_SECRET,terms=String(env.HUMANITY_TERMS_VERSION);
 try{
  await humanityCommercialSchema(db);
  if(action==="start"){
   const fields=humanityCommercialFields(form,terms);
   if(!fields)return reply({error:"invalid-fields-or-consent"},400);
   const ip=request.headers.get("CF-Connecting-IP");
   if(!ip)return reply({error:"network-identity-unavailable"},403);
   const ipHash=await registrationDigest(secret,"ip-rate",ip),session=randomHex(32),sessionHash=await hashCode(session),draft=crypto.randomUUID(),code=registrationCode(),digest=await registrationDigest(secret,sessionHash,code);
   // Retain transient session data for at most a day when new registrations occur.
   // The operational retention and deletion schedule still requires approval.
   await db.prepare("DELETE FROM commercial_reg_sessions_v1 WHERE expires_at<?").bind(now-86400).run();
   const claim=await db.prepare("INSERT INTO commercial_reg_sessions_v1(session_hash,draft_id,email,name,country,message,lang,terms_version,consent_at,ip_hash,otp_hash,expires_at,state) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,'sending' WHERE (SELECT COUNT(*) FROM commercial_reg_sessions_v1 WHERE email=? AND consent_at>=?)<3 AND (SELECT COUNT(*) FROM commercial_reg_sessions_v1 WHERE ip_hash=? AND consent_at>=?)<10 AND (SELECT COUNT(*) FROM commercial_reg_sessions_v1 WHERE consent_at>=?)<100").bind(sessionHash,draft,fields.email,fields.name,fields.country,fields.message,fields.lang,terms,now,ipHash,digest,now+900,fields.email,now-900,ipHash,now-900,now-3600).run();
   if(Number(claim.meta?.changes)!==1)return reply({error:"rate-limit"},429);
   let accepted=false;
   try{
    const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"humanity-commercial-reg-"+draft},redirect:"manual",signal:AbortSignal.timeout(10000),body:JSON.stringify({from:sender,to:[fields.email],subject:"The Book of Humanity - Email verification",text:fields.lang==="ar"?"رمز التحقق: "+code+" — صالح لمدة 15 دقيقة. لم يتم إنشاء فاتورة أو تحصيل أي مبلغ.":"Your verification code: "+code+" — valid for 15 minutes. No invoice or payment has been created."})});
    accepted=res.ok;
   }catch{}
   await db.prepare("UPDATE commercial_reg_sessions_v1 SET state=? WHERE session_hash=? AND state='sending'").bind(accepted?"sent":"failed",sessionHash).run();
   if(!accepted)return reply({error:"email-unconfirmed"},502);
   return reply({status:"verification-required",expires_in:900},200,session);
  }
  const cookie=(request.headers.get("Cookie")||"").match(/(?:^|;\s*)__Host-humanity_commercial=([a-f0-9]{64})(?:;|$)/),code=String(form.get("code")||"");
  if(!cookie||!/^\d{8}$/.test(code))return reply({error:"invalid-verification"},400);
  const hash=await hashCode(cookie[1]),digest=await registrationDigest(secret,hash,code);
  await db.batch([
   db.prepare("UPDATE commercial_reg_sessions_v1 SET attempts=attempts+1,state=CASE WHEN otp_hash=? THEN 'verified' ELSE state END,verified_at=CASE WHEN otp_hash=? THEN ? ELSE verified_at END WHERE session_hash=? AND state='sent' AND expires_at>=? AND attempts<5 AND terms_version=?").bind(digest,digest,now,hash,now,terms),
   db.prepare("INSERT OR IGNORE INTO commercial_reg_drafts_v1(id,session_hash,email,name,country,message,lang,terms_version,consent_at,verified_at,amount_microusd,status) SELECT draft_id,session_hash,email,name,country,message,lang,terms_version,consent_at,verified_at,10000000,'awaiting_checkout' FROM commercial_reg_sessions_v1 WHERE session_hash=? AND state='verified' AND otp_hash=? AND expires_at>=? AND terms_version=?").bind(hash,digest,now,terms)
  ]);
  const row=await db.prepare("SELECT d.id FROM commercial_reg_drafts_v1 d JOIN commercial_reg_sessions_v1 s ON s.session_hash=d.session_hash WHERE d.session_hash=? AND s.otp_hash=? AND s.expires_at>=? AND d.terms_version=?").bind(hash,digest,now,terms).first();
  if(!row)return reply({error:"verification-failed"},403);
  return reply({status:"verified-awaiting-checkout",draft_id:row.id,amount_usdt:"10",checkout_enabled:false});
 }catch{return reply({error:"registration-unavailable"},503)}
}


// Staging only. Public registration remains closed until direct checkout, recovery and fulfillment are tested.
function humanityDirectRegistrationApproved(env){return bookReleaseState(env).checkoutOpen;}
async function humanityDirectRegistrationSchema(db){
 await initDirectLedger(db);
 await db.batch([
  db.prepare("CREATE TABLE IF NOT EXISTS direct_reg_sessions_v16(session_hash TEXT PRIMARY KEY,draft_id TEXT NOT NULL UNIQUE,email TEXT NOT NULL,name TEXT NOT NULL,country TEXT NOT NULL,message TEXT NOT NULL,lang TEXT NOT NULL CHECK(lang IN ('ar','en')),terms_version TEXT NOT NULL,consent_at INTEGER NOT NULL,ip_hash TEXT NOT NULL,otp_hash TEXT NOT NULL,expires_at INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,state TEXT NOT NULL CHECK(state IN ('sending','sent','failed','verified')),verified_at INTEGER)"),
  db.prepare("CREATE INDEX IF NOT EXISTS direct_reg_email_time_v16 ON direct_reg_sessions_v16(email,consent_at)"),
  db.prepare("CREATE INDEX IF NOT EXISTS direct_reg_ip_time_v16 ON direct_reg_sessions_v16(ip_hash,consent_at)"),
 ]);
}
async function handleHumanityDirectRegistration(request,env,action){
 const reply=humanityRegistrationJSON,url=new URL(request.url);
 if(url.hostname!==officialHost)return reply({error:"official-domain-required"},403);
 if(!humanityDirectRegistrationApproved(env))return reply({error:"registration-closed"},503);
 if(request.method!=="POST")return reply({error:"method-not-allowed"},405);
 if(request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site")return reply({error:"origin"},403);
 if(!env.DB||!env.RESEND_API_KEY||!env.TURNSTILE_SECRET_KEY)return reply({error:"configuration"},503);
 const form=await smallForm(request);
 if(!form)return reply({error:"invalid-form"},400);
 const check=await verifyTurnstile(request,env,form.get("cf-turnstile-response")||"",action==="start"?"commercial_start":"commercial_verify");
 if(!check.ok)return reply({error:"challenge"},403);
 const db=env.DB,now=Math.floor(Date.now()/1000),secret=env.HUMANITY_REGISTRATION_SECRET,terms=String(env.HUMANITY_TERMS_VERSION);
 try{
  await humanityDirectRegistrationSchema(db);
  if(action==="start"){
   const fields=humanityCommercialFields(form,terms);
   if(!fields)return reply({error:"invalid-fields-or-consent"},400);
   const ip=request.headers.get("CF-Connecting-IP");
   if(!ip)return reply({error:"network-identity-unavailable"},403);
   const ipHash=await registrationDigest(secret,"ip-rate",ip),session=randomHex(32),sessionHash=await hashCode(session),draft=crypto.randomUUID(),code=registrationCode(),digest=await registrationDigest(secret,sessionHash,code);
   // Retain transient session data for at most a day when new registrations occur.
   // The operational retention and deletion schedule still requires approval.
   await db.prepare("DELETE FROM direct_reg_sessions_v16 WHERE expires_at<?").bind(now-86400).run();
   const claim=await db.prepare("INSERT INTO direct_reg_sessions_v16(session_hash,draft_id,email,name,country,message,lang,terms_version,consent_at,ip_hash,otp_hash,expires_at,state) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,'sending' WHERE (SELECT COUNT(*) FROM direct_reg_sessions_v16 WHERE email=? AND consent_at>=?)<3 AND (SELECT COUNT(*) FROM direct_reg_sessions_v16 WHERE ip_hash=? AND consent_at>=?)<10 AND (SELECT COUNT(*) FROM direct_reg_sessions_v16 WHERE consent_at>=?)<100").bind(sessionHash,draft,fields.email,fields.name,fields.country,fields.message,fields.lang,terms,now,ipHash,digest,now+900,fields.email,now-900,ipHash,now-900,now-3600).run();
   if(Number(claim.meta?.changes)!==1)return reply({error:"rate-limit"},429);
   let accepted=false;
   try{
    const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"humanity-direct-reg-"+draft},redirect:"manual",signal:AbortSignal.timeout(10000),body:JSON.stringify({from:sender,to:[fields.email],subject:"The Book of Humanity - Email verification",text:fields.lang==="ar"?"رمز التحقق: "+code+" — صالح لمدة 15 دقيقة. لم يتم إنشاء فاتورة أو تحصيل أي مبلغ.":"Your verification code: "+code+" — valid for 15 minutes. No invoice or payment has been created."})});
    accepted=res.ok;
   }catch{}
   await db.prepare("UPDATE direct_reg_sessions_v16 SET state=? WHERE session_hash=? AND state='sending'").bind(accepted?"sent":"failed",sessionHash).run();
   if(!accepted)return reply({error:"email-unconfirmed"},502);
   return reply({status:"verification-required",expires_in:900},200,session);
  }
  const cookie=(request.headers.get("Cookie")||"").match(/(?:^|;\s*)__Host-humanity_commercial=([a-f0-9]{64})(?:;|$)/),code=String(form.get("code")||"");
  if(!cookie||!/^\d{8}$/.test(code))return reply({error:"invalid-verification"},400);
  const hash=await hashCode(cookie[1]),digest=await registrationDigest(secret,hash,code);
  await db.batch([
   db.prepare("UPDATE direct_reg_sessions_v16 SET attempts=attempts+1,state=CASE WHEN otp_hash=? THEN 'verified' ELSE state END,verified_at=CASE WHEN otp_hash=? THEN ? ELSE verified_at END,expires_at=CASE WHEN otp_hash=? THEN ? ELSE expires_at END WHERE session_hash=? AND state='sent' AND expires_at>=? AND attempts<5 AND terms_version=?").bind(digest,digest,now,digest,now+7200,hash,now,terms),
   db.prepare("INSERT OR IGNORE INTO direct_verified_drafts_v16(id,session_hash,email,name,country,message,lang,terms_version,consent_at,verified_at) SELECT draft_id,session_hash,email,name,country,message,lang,terms_version,consent_at*1000,verified_at*1000 FROM direct_reg_sessions_v16 WHERE session_hash=? AND state='verified' AND otp_hash=? AND expires_at>=? AND terms_version=?").bind(hash,digest,now,terms)
  ]);
  const row=await db.prepare("SELECT d.id,s.expires_at FROM direct_verified_drafts_v16 d JOIN direct_reg_sessions_v16 s ON s.session_hash=d.session_hash WHERE d.session_hash=? AND s.otp_hash=? AND s.expires_at>=? AND d.terms_version=?").bind(hash,digest,now,terms).first();
  if(!row)return reply({error:"verification-failed"},403);
  return reply({status:"verified-awaiting-checkout",draft_id:row.id,checkout_enabled:false},200,cookie[1],row.expires_at-now);
 }catch{return reply({error:"registration-unavailable"},503)}
}


// Staged checkout controller: intentionally disabled until the payment wallet, legal terms,
// recovery and delivery pipeline are verified in the actual production environment.
function humanityDirectCheckoutApproved(env){return false;}
async function handleHumanityDirectCheckout(request,env,action){
 const reply=humanityRegistrationJSON,url=new URL(request.url);
 if(url.hostname!==officialHost)return reply({error:"official-domain-required"},403);
 if(!humanityDirectCheckoutApproved(env))return reply({error:"checkout-closed"},503);
 if(request.method!=="POST")return reply({error:"method-not-allowed"},405);
 if(request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site")return reply({error:"origin"},403);
 const cookie=(request.headers.get("Cookie")||"").match(/(?:^|;\s*)__Host-humanity_commercial=([a-f0-9]{64})(?:;|$)/);
 if(!cookie)return reply({error:"verification-required"},403);
 const form=await smallForm(request);
 if(!form)return reply({error:"invalid-form"},400);
 const now=Date.now(),db=env.DB,terms=String(env.HUMANITY_TERMS_VERSION||"");
 try{
  const sessionHash=await hashCode(cookie[1]);
  const draft=await db.prepare("SELECT d.id FROM direct_verified_drafts_v16 d JOIN direct_reg_sessions_v16 s ON s.session_hash=d.session_hash WHERE d.session_hash=? AND s.state='verified' AND s.expires_at>=? AND d.terms_version=?").bind(sessionHash,Math.floor(now/1000),terms).first();
  if(!draft)return reply({error:"verification-required"},403);
  let invoice=await db.prepare("SELECT * FROM direct_invoices_v16 WHERE draft_id=?").bind(draft.id).first();
  if(action==="create"){
   if(form.get("confirm")!=="yes")return reply({error:"explicit-confirmation-required"},400);
   const challenge=await verifyTurnstile(request,env,form.get("cf-turnstile-response")||"","commercial_invoice");
   if(!challenge.ok)return reply({error:"challenge"},403);
   // Only the public extended key is permitted here. Never accept a seed or private key.
   const xpub=env.HUMANITY_DIRECT_WALLET_XPUB,node=watchOnlyTronNode(xpub),walletId=await hashCode(xpub);
   if(!invoice)invoice=await reserveDirectInvoice(db,{draftId:draft.id,termsVersion:terms,startUTC:env.HUMANITY_CAMPAIGN_START_UTC,walletId,now});
   if(!invoice)return reply({error:"campaign-unavailable"},409);
   if(invoice.wallet_id!==walletId)return reply({error:"wallet-review"},409);
   if(invoice.state==="reserved")invoice=await bindDirectAddress(db,invoice.slot,walletId,await deriveWatchOnlyTron(node,invoice.slot),now);
  }else if(action==="confirm"){
   if(!invoice)return reply({error:"no-invoice"},404);
   const txid=String(form.get("txid")||"").trim().toLowerCase();
   if(!hex64(txid))return reply({error:"invalid-txid"},400);
   // Per-invoice request throttle; receipt is always fetched from the trusted node.
   await db.prepare("CREATE TABLE IF NOT EXISTS direct_receipt_checks_v16(slot INTEGER PRIMARY KEY,last_check INTEGER NOT NULL)").run();
   const claim=await db.prepare("INSERT INTO direct_receipt_checks_v16(slot,last_check) VALUES(?,?) ON CONFLICT(slot) DO UPDATE SET last_check=excluded.last_check WHERE direct_receipt_checks_v16.last_check<=?").bind(invoice.slot,now,now-15000).run();
   if(Number(claim.meta?.changes)!==1)return reply({error:"rate-limit"},429);
   const result=await settleDirectReceipt(db,invoice.slot,await fetchSolidReceipt(txid,env),txid,now);
   return reply(result);
  }else if(action!=="status")return reply({error:"invalid-action"},400);
  if(!invoice)return reply({status:"no-invoice"});
  return reply({status:invoice.state,day:invoice.campaign_day,amount_usdt:invoice.amount_microusd/1000000,received_usdt:invoice.received/1000000,expires_utc:new Date(invoice.expires_at).toISOString(),network:"TRC20",payment_address:invoice.state==="unpaid"||invoice.state==="partial"? (invoice.expires_at>now?invoice.pay_address:null):null});
 }catch{return reply({error:"checkout-unavailable"},503)}
}

// Shared recipient checkout staging. Hard closed until UI, legal, exchange evidence and live tests.
function humanitySharedCheckoutApproved(env){return bookReleaseState(env).checkoutOpen;}
async function handleHumanitySharedCheckout(request,env,action){
 const reply=humanityRegistrationJSON,url=new URL(request.url);
 if(url.hostname!==officialHost)return reply({error:"official-domain-required"},403);
 if(!humanitySharedCheckoutApproved(env))return reply({error:"checkout-closed"},503);
 if(request.method!=="POST")return reply({error:"method-not-allowed"},405);
 if(request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site")return reply({error:"origin"},403);
 const cookie=(request.headers.get("Cookie")||"").match(/(?:^|;\s*)__Host-humanity_commercial=([a-f0-9]{64})(?:;|$)/);
 const form=await smallForm(request);
 if(!cookie||!form)return reply({error:"verification-required"},403);
 const db=env.DB,now=Date.now(),terms=String(env.HUMANITY_TERMS_VERSION||"");
 try{
  const sessionHash=await hashCode(cookie[1]);
  const draft=await db.prepare("SELECT d.id FROM direct_verified_drafts_v16 d JOIN direct_reg_sessions_v16 s ON s.session_hash=d.session_hash WHERE d.session_hash=? AND s.state='verified' AND s.expires_at>=? AND d.terms_version=?").bind(sessionHash,Math.floor(now/1000),terms).first();
  if(!draft)return reply({error:"verification-required"},403);
  await initShared(db);
  const receiver=await bindBookReceiver(db,env);
  let invoice=await db.prepare("SELECT * FROM shared_invoices_v16 WHERE id=?").bind(draft.id).first();
  if(action==="create"){
   if(form.get("confirm")!=="yes")return reply({error:"explicit-confirmation-required"},400);
   const challenge=await verifyTurnstile(request,env,form.get("cf-turnstile-response")||"","commercial_invoice");
   if(!challenge.ok)return reply({error:"challenge"},403);
   const precision=Number(form.get("precision"));
   if(!sharedCapacity(precision))return reply({error:"invalid-precision"},400);
   if(!invoice)invoice=await reserveShared(db,{draftId:draft.id,termsVersion:terms,startUTC:env.HUMANITY_CAMPAIGN_START_UTC,precision,now});
   if(!invoice)return reply({error:"campaign-or-precision-unavailable"},409);
  }else if(!invoice)return reply({error:"no-invoice"},404);
  if(action==="challenge"){
   const address=String(form.get("sender")||"").trim();
   if(!await validClaimedTronAddress(address))return reply({error:"invalid-address"},400);
   const bytes=getBytes(toBeHex(decodeBase58(address),25)),senderHex=Array.from(bytes.slice(1,21),x=>x.toString(16).padStart(2,"0")).join("");
   const nonce=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join("");
   const challenge=await createSharedChallenge(db,draft.id,senderHex,nonce,now,receiver.address);
   return challenge?reply(challenge):reply({error:"challenge-unavailable"},409);
  }
  if(action==="prove"){
   const ok=await verifySharedChallenge(db,draft.id,String(form.get("signature")||""),recoverTronSender,hashCode,now,receiver.address);
   return ok?reply({status:"wallet-verified"}):reply({error:"proof-invalid-or-used"},403);
  }
  if(action==="confirm"||action==="exchange"){
   const txid=String(form.get("txid")||"").trim().toLowerCase();
   if(!hex64(txid))return reply({error:"invalid-txid"},400);
   await db.prepare("CREATE TABLE IF NOT EXISTS shared_receipt_checks_v16(invoice_id TEXT PRIMARY KEY,last_check INTEGER NOT NULL)").run();
   const claim=await db.prepare("INSERT INTO shared_receipt_checks_v16(invoice_id,last_check) VALUES(?,?) ON CONFLICT(invoice_id) DO UPDATE SET last_check=excluded.last_check WHERE shared_receipt_checks_v16.last_check<=?").bind(draft.id,now,now-15000).run();
   if(Number(claim.meta?.changes)!==1)return reply({error:"rate-limit"},429);
   const receipt=await fetchSolidReceipt(txid,env),events=extractSharedEvents(receipt,txid,receiver.hex);
   if(events.length>100)return reply({error:"manual-review-required"},409);
   // Avoid disclosing other customers' records; a submitted txid never proves payment ownership.
   for(const event of events)await recordSharedEvent(db,event,now);
   if(action==="exchange"){
    if(!humanityExchangeReviewApproved(env))return reply({error:"exchange-checkout-closed"},503);
    const review=await submitExchangeClaim(db,{invoiceId:draft.id,txid,provider:String(form.get("provider")||""),withdrawalRef:String(form.get("withdrawal_ref")||""),now});
    return reply(review);
   }
   invoice=await db.prepare("SELECT * FROM shared_invoices_v16 WHERE id=?").bind(draft.id).first();
  }else if(!["create","status"].includes(action))return reply({error:"invalid-action"},400);
  const proof=await db.prepare("SELECT 1 AS ok FROM shared_wallet_proofs_v16 WHERE invoice_id=?").bind(draft.id).first();
  const paymentReady=invoice.state==="waiting"&&invoice.expires_at>now&&humanitySharedCheckoutApproved(env)&&humanitySharedFulfillmentApproved(env)&&humanitySharedReconcileApproved(env)&&(!!proof||(humanityExchangeReviewApproved(env)&&humanityReceiptIntakeApproved(env)));
  return reply({status:invoice.state,amount_usdt:sharedFormatAmount(invoice.amount),network:"TRC20",expires_utc:new Date(invoice.expires_at).toISOString(),wallet_verified:!!proof,exchange_review_required:!proof,payment_instructions_enabled:paymentReady,payment_address:paymentReady?receiver.address:null});
 }catch{return reply({error:"checkout-unavailable"},503)}
}

// Server-rendered registration flow using the commercial registration backend.
// It is deliberately inaccessible until final bilingual terms and launch approval are configured.
function humanityRegistrationUI(env,lang,step="start",message="",status=200,draftId="",cookie=""){
 const ar=lang==="ar",t=(en,a)=>esc(ar?a:en),terms=String(env.HUMANITY_TERMS_VERSION||"");
 const hidden='<input type="hidden" name="lang" value="'+lang+'">';
 const textTerms=ar?env.HUMANITY_FINAL_TERMS_AR:env.HUMANITY_FINAL_TERMS_EN;
 const error=message?'<p class="notice" role="alert">'+esc(message)+'</p>':"";
 let body="";
 if(step==="verified"){
  body='<h1>'+t("Email verified","تم تأكيد البريد الإلكتروني")+'</h1><p>'+t("Your registration draft was saved. No invoice has been issued, and no payment has been taken.","تم حفظ مسودة تسجيلك. لم تصدر فاتورة ولم يُحصّل أي مبلغ.")+'</p><p>'+t("Reference","رقم المرجع")+': <b dir="ltr">'+esc(uuidFormat.test(draftId)?draftId:"")+'</b></p><p>'+(humanitySharedCheckoutApproved(env)?'<a href="/shared-checkout?lang='+lang+'">'+t("Continue to checkout","متابعة إلى الدفع")+'</a>':t("Checkout is still closed. Do not transfer funds.","الدفع لا يزال مغلقاً. لا تحول أي أموال."))+'</p>';
 }else if(step==="verify"){
  body='<h1>'+t("Verify your email","تحقق من بريدك")+'</h1><p>'+t("Enter the eight-digit code sent to your email. It expires after 15 minutes. Do not share it with anyone.","أدخل الرمز المكون من ثمانية أرقام المرسل إلى بريدك. تنتهي صلاحيته بعد 15 دقيقة. لا تشاركه مع أحد.")+'</p>'+error+'<form method="post" action="/register/verify?lang='+lang+'">'+hidden+'<label>'+t("Verification code","رمز التحقق")+'<input type="text" name="code" inputmode="numeric" pattern="[0-9]{8}" maxlength="8" autocomplete="one-time-code" dir="ltr" required></label>'+checkoutChallenge("commercial_verify")+'<button>'+t("Confirm email","تأكيد البريد")+'</button></form>';
 }else{
  body='<h1>'+t("Create your personal page","أنشئ صفحتك الشخصية")+'</h1><p>'+t("Purchase opens with an invoice. Review the exact amount and accepted payment method before sending funds.","تبدأ عملية الشراء بفاتورة. راجع المبلغ الدقيق وطريقة الدفع المقبولة قبل التحويل.")+'</p>'+error+'<form method="post" action="/register/start?lang='+lang+'">'+hidden+'<input type="hidden" name="terms_version" value="'+esc(terms)+'"><label>'+t("Display name","اسم العرض")+'<input name="name" maxlength="100" required></label><label>'+t("Country","الدولة")+'<input name="country" maxlength="80" required></label><label>'+t("Message to humanity (up to 500 characters)","رسالتك إلى البشرية (حتى 500 حرف)")+'<textarea name="message" maxlength="500" rows="5" required></textarea></label><label>'+t("Email (not for publication)","البريد الإلكتروني (ليس للنشر)")+'<input name="email" type="email" maxlength="254" autocomplete="email" dir="ltr" required></label><details><summary>'+t("Purchase, publication and privacy terms","شروط الشراء والنشر والخصوصية")+' · '+esc(terms)+'</summary><article>'+esc(textTerms)+'</article></details><label class="check"><input name="publication" value="yes" type="checkbox" required>'+t("I have the right to submit this content and agree to publication under the stated terms.","أملك حق تقديم هذا المحتوى وأوافق على نشره وفق الشروط المبينة.")+'</label><label class="check"><input name="terms" value="yes" type="checkbox" required>'+t("I have read and accept the stated terms and privacy policy.","قرأت الشروط وسياسة الخصوصية المبينة وأوافق عليها.")+'</label>'+checkoutChallenge("commercial_start")+'<button>'+t("Send verification code","إرسال رمز التحقق")+'</button></form>';
 }
 const html='<!doctype html><html lang="'+lang+'" dir="'+(ar?"rtl":"ltr")+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'+t("Registration","التسجيل")+' | The Book of Humanity</title><style>*{box-sizing:border-box}body{margin:0;background:#10151e;color:#f8f1e0;font:16px/1.7 system-ui,sans-serif}main{max-width:680px;margin:auto;padding:22px}h1,a{color:#e5ca91}label{display:block;margin:14px 0}input:not([type=checkbox]),textarea{display:block;width:100%;background:#1c2533;color:white;border:1px solid #667487;border-radius:8px;padding:12px;font:inherit}button{background:#e5ca91;color:#10151e;width:100%;border:0;border-radius:8px;padding:14px;margin-top:14px;font:700 16px system-ui;cursor:pointer}.check{display:flex;align-items:flex-start;gap:10px}.check input{flex:none;margin-top:8px}details,.notice{border:1px solid #a88b56;border-radius:8px;padding:12px}article{white-space:pre-wrap;overflow-wrap:anywhere}summary{cursor:pointer}b{overflow-wrap:anywhere}.cf-turnstile{margin-top:15px}</style></head><body><main><small dir="ltr">THE BOOK OF HUMANITY · FOUNDING EDITION</small><nav><a href="/">'+t("Home","الرئيسية")+'</a> · <a href="/register?lang='+lang+'">'+t("Start again","بدء التسجيل من جديد")+'</a></nav>'+body+'</main></body></html>';
 const headers=new Headers({"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"same-origin","X-Robots-Tag":"noindex, nofollow","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; script-src https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"});
 if(cookie)headers.set("Set-Cookie",cookie);
 return new Response(html,{status,headers});
}
async function humanityRegistrationWeb(request,env,action=""){
 const url=new URL(request.url),lang=url.searchParams.get("lang")==="ar"?"ar":"en",ar=lang==="ar";
 if(url.hostname!==officialHost)return new Response("Official domain required",{status:403});
 if(!humanityDirectRegistrationApproved(env)){
  if(action)return humanityRegistrationJSON({error:"registration-closed"},503);
  return humanityCommercialPreview(request);
 }
 if(!action){
  if(!["GET","HEAD"].includes(request.method))return humanityRegistrationJSON({error:"method-not-allowed"},405);
  const response=humanityRegistrationUI(env,lang);
  return request.method==="HEAD"?new Response(null,{headers:response.headers,status:response.status}):response;
 }
 if(request.method!=="POST")return humanityRegistrationJSON({error:"method-not-allowed"},405);
 const result=await handleHumanityDirectRegistration(request,env,action),data=await result.json();
 if(result.ok&&data.status==="verification-required")return humanityRegistrationUI(env,lang,"verify","",200,"",result.headers.get("Set-Cookie")||"");
 if(result.ok&&data.status==="verified-awaiting-checkout")return humanityRegistrationUI(env,lang,"verified","",200,data.draft_id,result.headers.get("Set-Cookie")||"");
 const messages={
 "invalid-fields-or-consent":["Please review the fields and consent boxes.","راجع الحقول وخانات الموافقة."],
 "rate-limit":["Too many requests. Try again later.","طلبات كثيرة. أعد المحاولة لاحقاً."],
 "challenge":["Security verification failed. Please try again.","تعذر التحقق الأمني. حاول مجدداً."],
 "verification-failed":["Incorrect or expired code. Check your email, or start again.","الرمز غير صحيح أو منتهي الصلاحية. افحص بريدك أو ابدأ من جديد."],
 "email-unconfirmed":["Email delivery was not confirmed. Do not repeat requests rapidly.","لم يتأكد إرسال البريد. لا تكرر الطلبات بسرعة."],
 "invalid-verification":["Invalid verification session or code. Start again if needed.","جلسة التحقق أو الرمز غير صالح. ابدأ من جديد عند الحاجة."]
 };
 const m=messages[data.error]||["Registration is temporarily unavailable.","التسجيل غير متاح مؤقتاً."];
 return humanityRegistrationUI(env,lang,action==="verify"?"verify":"start",m[ar?1:0],result.status);
}



// Server-rendered staged customer checkout, no live payment instructions.
async function humanitySharedCheckoutWeb(request,env,action="view"){
 const url=new URL(request.url),lang=url.searchParams.get("lang")==="ar"?"ar":"en",ar=lang==="ar",t=(en,a)=>esc(ar?a:en);
 const page=(body,status=200)=>new Response(request.method==="HEAD"?null:'<!doctype html><html lang="'+lang+'" dir="'+(ar?"rtl":"ltr")+'"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>The Book of Humanity | Checkout</title><style>*{box-sizing:border-box}body{background:#10151e;color:#f8f1e0;font:16px/1.8 system-ui;margin:0}main{max-width:650px;margin:auto;padding:22px}h1,a{color:#e5ca91}article,form{border:1px solid #a88b56;padding:16px;border-radius:10px;margin:14px 0}label{display:block;margin:12px 0}button,input,select,textarea{font:inherit;width:100%;padding:10px;margin-top:6px}button{background:#e5ca91;border:0;border-radius:8px;font-weight:700}pre{white-space:pre-wrap;overflow-wrap:anywhere}input,textarea,select{color:white;background:#1b2431;border:1px solid #8090a0}input[type=checkbox]{width:auto}</style><main><small>THE BOOK OF HUMANITY</small><h1>'+t("Participation checkout","إتمام المشاركة")+'</h1>'+body+'<p><a href="/">'+t("Home","الرئيسية")+'</a></p></main></html>',{status,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Frame-Options":"DENY","X-Content-Type-Options":"nosniff","Referrer-Policy":"same-origin","X-Robots-Tag":"noindex, nofollow","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; script-src https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
 if(url.hostname!==officialHost)return page(t("Official domain required.","استخدم النطاق الرسمي."),403);
 if(!humanitySharedCheckoutApproved(env))return page(t("Checkout is closed. Do not send funds.","الدفع مغلق. لا تحول أي أموال."),503);
 const notice='<article>'+t("Staged checkout. Payment instructions are not enabled. Do not send funds.","واجهة قيد التجهيز. تعليمات الدفع غير مفعلة. لا تحول أي أموال.")+'</article>';
 const form=(a,body,button)=>'<form method="post" action="/shared-checkout/'+a+'?lang='+lang+'">'+body+'<button>'+button+'</button></form>';
 const field=(name,label,max)=>'<label>'+label+'<input required name="'+name+'" maxlength="'+max+'" dir="ltr"></label>';
 let data=null;
 if(action==="view"){
  if(!["GET","HEAD"].includes(request.method))return page(notice,405);
 }else{
  if(request.method!=="POST")return page(notice,405);
  const result=await handleHumanitySharedCheckout(request,env,action);data=await result.json();
  if(!result.ok)return page(notice+'<p role="alert">'+t("Request unavailable or invalid. No payment has been authorized. Return to registration if your session expired.","الطلب غير متاح أو غير صالح. لم يعتمد أي دفع. أعد التسجيل إذا انتهت الجلسة.")+'</p><a href="/register?lang='+lang+'">'+t("Registration","التسجيل")+'</a>',result.status);
 }
 let out=data?.payment_instructions_enabled?"":notice;
 if(data?.message){
  out+='<article><h2>'+t("Wallet ownership challenge","رسالة إثبات ملكية المحفظة")+'</h2><p>'+t("Sign this message only, not a transaction. Never share your recovery phrase or private key.","وقّع هذه الرسالة فقط لا معاملة مالية. لا تشارك عبارة الاسترداد أو المفتاح الخاص.")+'</p><pre dir="ltr">'+esc(data.message)+'</pre></article>'+form("prove",field("signature",t("Message signature","توقيع الرسالة"),132),t("Verify signature","تحقق من التوقيع"));
 }else if(data?.amount_usdt){
  out+='<article><p>'+t("Invoice amount","مبلغ الفاتورة")+': <b dir="ltr">'+esc(data.amount_usdt)+' USDT</b></p><p>'+t("Status","الحالة")+': '+esc(data.status)+'</p><p>'+t("Expires UTC","تنتهي بتوقيت UTC")+': '+esc(data.expires_utc)+'</p></article>';
  if(data.payment_instructions_enabled&&data.payment_address)out+='<article><h2>'+t("Payment details","بيانات الدفع")+'</h2><p>'+t("Network: TRON (TRC20) only. Transfer the exact net invoice amount once; wallet or exchange fees are separate. Do not pay after expiry. Check the recipient address in your wallet.","الشبكة TRON (TRC20) فقط. حوّل صافي مبلغ الفاتورة المحدد مرة واحدة؛ رسوم المحفظة أو المنصة منفصلة. لا تدفع بعد انتهاء الصلاحية وتحقق من عنوان المستلم.")+'</p><p dir="ltr" style="overflow-wrap:anywhere">'+esc(data.payment_address)+'</p><p>'+t("For this release, pay only from the personal wallet you verified. Do not withdraw from an exchange.","لهذا الإصدار، ادفع فقط من المحفظة الشخصية التي وثّقتها. لا ترسل من منصة تداول.")+'</p></article>';
  if(data.status==="waiting"&&!data.wallet_verified)out+=form("challenge",field("sender",t("Personal sending wallet address","عنوان محفظة الإرسال الشخصية"),34),t("Request ownership message","طلب رسالة إثبات الملكية"));
  if(humanityReceiptIntakeApproved(env))out+='<form method="post" enctype="multipart/form-data" action="/receipt-intake?lang='+lang+'">'+field("txid",t("Transaction ID","رقم المعاملة"),64)+'<label>'+t("Exchange name (optional for personal wallets)","اسم منصة التداول (اختياري للمحافظ الشخصية)")+'<input name="provider" maxlength="40"></label><label>'+t("Exchange withdrawal reference","مرجع السحب من المنصة")+'<input name="withdrawal_ref" maxlength="128" dir="ltr"></label><label>'+t("Receipt image, JPEG or PNG, max 400 KB. Hide unrelated personal details.","صورة إيصال JPEG أو PNG بحد أقصى 400 كيلوبايت. أخفِ البيانات الشخصية غير اللازمة.")+'<input type="file" name="receipt" accept="image/png,image/jpeg" required></label>'+checkoutChallenge("receipt_intake")+'<button>'+t("Submit receipt for review","إرسال الإيصال للمراجعة")+'</button></form>';
  out+=form("confirm",field("txid",t("Transaction ID (TXID)","رقم المعاملة (TXID)"),64),t("Check existing receipt","فحص إيصال موجود"));
  if(humanityExchangeReviewApproved(env))out+=form("exchange",field("txid",t("Transaction ID","رقم المعاملة"),64)+field("provider",t("Exchange name","اسم منصة التداول"),40)+field("withdrawal_ref",t("Withdrawal reference","مرجع السحب"),128),t("Request review, not automatic credit","طلب مراجعة لا اعتماد آلي"));
 }else if(data?.status){out+='<p>'+t("Request recorded. Refresh invoice status.","تم تسجيل الطلب. حدّث حالة الفاتورة.")+'</p>';}
 else out+=form("create",'<label>'+t("Supported decimal precision","عدد المنازل العشرية المدعومة")+'<select name="precision"><option>6</option><option>5</option><option>4</option><option>3</option><option>2</option></select></label><label><input type="checkbox" name="confirm" value="yes" required> '+t("I understand no payment is authorized yet.","أفهم أن الدفع لم يعتمد بعد.")+'</label>'+checkoutChallenge("commercial_invoice"),t("Prepare invoice","تجهيز الفاتورة"));
 out+=form("status","",t("Refresh invoice status","تحديث حالة الفاتورة"));
 return page(out);
}

// Commercial payment staging. No environment flags are enabled by this change.
// An invoice is created at most once per verified draft. Ambiguous creates are held for review.
function humanityCheckoutApproved(env){
 return false; // NOWPayments commercial checkout retired by owner request. Do not re-enable through environment flags.
}
async function humanityCheckoutSchema(db){
 await db.batch([
  db.prepare("CREATE TABLE IF NOT EXISTS commercial_invoice_v1 (draft_id TEXT PRIMARY KEY REFERENCES commercial_reg_drafts_v1(id),order_id TEXT NOT NULL UNIQUE,payment_id TEXT UNIQUE,pay_address TEXT UNIQUE,amount_microusd INTEGER NOT NULL CHECK(amount_microusd=10000000),state TEXT NOT NULL CHECK(state IN ('creating','quoted','review')),created_at INTEGER NOT NULL,last_check INTEGER NOT NULL DEFAULT 0)"),
  db.prepare("CREATE TABLE IF NOT EXISTS commercial_entitlement_v1 (payment_id TEXT PRIMARY KEY REFERENCES commercial_invoice_v1(payment_id),draft_id TEXT NOT NULL UNIQUE,order_id TEXT NOT NULL UNIQUE,state TEXT NOT NULL CHECK(state IN ('eligible','hold')),observed_at INTEGER NOT NULL,reason TEXT NOT NULL)"),
  db.prepare("CREATE TABLE IF NOT EXISTS commercial_fulfillment_v1 (draft_id TEXT PRIMARY KEY REFERENCES commercial_reg_drafts_v1(id),payment_id TEXT NOT NULL UNIQUE,state TEXT NOT NULL CHECK(state IN ('pending','hold','rendering','sending','accepted','review','unknown')),created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL)")
 ]);
}
async function humanityCommercialObserve(env,row){
 if(!row||row.state!=="quoted"||!npPaymentId(row.payment_id))return {decision:"not-ready"};
 const response=await npLiveRequest(env,"payment/"+encodeURIComponent(row.payment_id));
 if(!response.ok)return {decision:"provider-unavailable"};
 const decision=npSettlement(row,response.data),gate=npGateDecision(decision),now=Date.now(),db=env.DB;
 if(gate){
  await db.batch([
   db.prepare("INSERT INTO commercial_entitlement_v1(payment_id,draft_id,order_id,state,observed_at,reason) SELECT payment_id,draft_id,order_id,?,?,? FROM commercial_invoice_v1 WHERE draft_id=? AND payment_id=? AND state='quoted' ON CONFLICT(payment_id) DO UPDATE SET state=CASE WHEN commercial_entitlement_v1.state='hold' OR excluded.state='hold' THEN 'hold' ELSE 'eligible' END,observed_at=MAX(commercial_entitlement_v1.observed_at,excluded.observed_at),reason=CASE WHEN commercial_entitlement_v1.state='hold' THEN commercial_entitlement_v1.reason ELSE excluded.reason END").bind(gate,now,decision,row.draft_id,row.payment_id),
   db.prepare("INSERT OR IGNORE INTO commercial_fulfillment_v1(draft_id,payment_id,state,created_at,updated_at) SELECT draft_id,payment_id,'pending',?,? FROM commercial_entitlement_v1 WHERE draft_id=? AND state='eligible'").bind(now,now,row.draft_id),
   db.prepare("UPDATE commercial_fulfillment_v1 SET state='hold',updated_at=? WHERE draft_id=? AND state='pending' AND EXISTS(SELECT 1 FROM commercial_entitlement_v1 e WHERE e.draft_id=commercial_fulfillment_v1.draft_id AND e.state='hold')").bind(now,row.draft_id)
  ]);
 }
 const stored=await db.prepare("SELECT state FROM commercial_entitlement_v1 WHERE draft_id=?").bind(row.draft_id).first();
 return {decision,entitlement:stored?.state||"not-issued"};
}
async function handleHumanityCommercialCheckout(request,env,action){
 const reply=humanityRegistrationJSON,url=new URL(request.url);
 if(url.hostname!==officialHost)return reply({error:"official-domain-required"},403);
 if(!humanityCheckoutApproved(env))return reply({error:"checkout-closed"},503);
 if(request.method!=="POST")return reply({error:"method-not-allowed"},405);
 if(request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site")return reply({error:"origin"},403);
 const cookie=(request.headers.get("Cookie")||"").match(/(?:^|;\s*)__Host-humanity_commercial=([a-f0-9]{64})(?:;|$)/);
 if(!cookie)return reply({error:"verification-required"},403);
 const form=await smallForm(request);
 if(!form)return reply({error:"invalid-form"},400);
 const db=env.DB,hash=await hashCode(cookie[1]),now=Date.now();
 try{
  const draft=await db.prepare("SELECT d.id,d.amount_microusd FROM commercial_reg_drafts_v1 d JOIN commercial_reg_sessions_v1 s ON s.session_hash=d.session_hash WHERE d.session_hash=? AND s.state='verified' AND s.expires_at>=? AND d.terms_version=? AND d.status='awaiting_checkout'").bind(hash,Math.floor(now/1000),String(env.HUMANITY_TERMS_VERSION)).first();
  if(!draft||draft.amount_microusd!==10000000)return reply({error:"verification-required"},403);
  await humanityCheckoutSchema(db);
  let row=await db.prepare("SELECT * FROM commercial_invoice_v1 WHERE draft_id=?").bind(draft.id).first();
  if(action==="status"){
   if(!row)return reply({status:"no-invoice"});
   if(row.state!=="quoted")return reply({status:"manual-review"});
   const claim=await db.prepare("UPDATE commercial_invoice_v1 SET last_check=? WHERE draft_id=? AND last_check<=?").bind(now,draft.id,now-15000).run();
   if(Number(claim.meta?.changes)!==1)return reply({error:"rate-limit"},429);
   const observed=await humanityCommercialObserve(env,row);
   const delivery=await db.prepare("SELECT state FROM commercial_fulfillment_v1 WHERE draft_id=?").bind(draft.id).first();
   return reply({status:"observed",...observed,delivery:delivery?.state||"not-issued"});
  }
  if(action!=="create"||form.get("confirm")!=="yes")return reply({error:"explicit-confirmation-required"},400);
  if(row)return reply({status:"invoice-already-exists",state:row.state},409);
  const challenge=await verifyTurnstile(request,env,form.get("cf-turnstile-response")||"","commercial_invoice");
  if(!challenge.ok)return reply({error:"challenge"},403);
  const query=new URLSearchParams({currency_from:"usdttrc20",currency_to:"usdttrc20",is_fixed_rate:"false",is_fee_paid_by_user:"false"}),minimum=await npLiveRequest(env,"min-amount?"+query);
  const min=Number(minimum.data?.min_amount);
  if(!minimum.ok||!Number.isFinite(min)||min<=0||min>10)return reply({error:"quote-unavailable"},503);
  const order="humanity-commercial-"+draft.id;
  // Stage the real provider call only after the separate, explicit merchant checkout approval.
  const claim=await db.prepare("INSERT OR IGNORE INTO commercial_invoice_v1(draft_id,order_id,amount_microusd,state,created_at) VALUES(?,?,10000000,'creating',?)").bind(draft.id,order,now).run();
  if(Number(claim.meta?.changes)!==1)return reply({error:"already-claimed"},409);
  let result;
  try{result=await npLiveRequest(env,"payment",{price_amount:10,price_currency:"usd",pay_amount:10,pay_currency:"usdttrc20",order_id:order,order_description:"The Book of Humanity - digital participation page",ipn_callback_url:"https://"+officialHost+npIPNPath,is_fixed_rate:false,is_fee_paid_by_user:false});}
  catch{await db.prepare("UPDATE commercial_invoice_v1 SET state='review' WHERE draft_id=? AND state='creating'").bind(draft.id).run();return reply({error:"creation-unconfirmed"},503);}
  const p=result.data,pid=npPaymentId(p?.payment_id);
  const valid=result.ok&&pid&&p.order_id===order&&p.pay_currency==="usdttrc20"&&npMicro(p.pay_amount)===10000000&&p.payment_status==="waiting"&&await validClaimedTronAddress(p.pay_address);
  if(!valid){await db.prepare("UPDATE commercial_invoice_v1 SET state='review',payment_id=? WHERE draft_id=? AND state='creating'").bind(pid,draft.id).run();return reply({error:"quote-review-required"},409);}
  await db.prepare("UPDATE commercial_invoice_v1 SET state='quoted',payment_id=?,pay_address=? WHERE draft_id=? AND state='creating'").bind(pid,p.pay_address,draft.id).run();
  // No payment address is exposed until the separately reviewed checkout UI and fulfillment are ready.
  return reply({status:"quote-recorded",payment_id:pid,amount_usdt:"10",network:"TRC20",payment_instructions_enabled:false});
 }catch{return reply({error:"checkout-unavailable"},503)}
}


// Fulfillment remains separately gated. Only existing verified entitlements may be served.
// One job per invocation; ambiguous mail requests are held, not automatically repeated.
function humanityFulfillmentApproved(env){
 return env.HUMANITY_FULFILLMENT_OPEN==="approved-commercial-fulfillment"&&!!env.DB&&!!env.BROWSER&&!!env.RESEND_API_KEY&&!!env.NOWPAYMENTS_API_KEY;
}
async function humanityFulfillNext(env){
 if(!humanityFulfillmentApproved(env))return "closed";
 const db=env.DB,now=Date.now();
 await humanityCheckoutSchema(db);
 // Rendering cannot send any mail. A stale render can be recovered; a stale send cannot.
 await db.batch([
  db.prepare("UPDATE commercial_fulfillment_v1 SET state='pending',updated_at=? WHERE state='rendering' AND updated_at<?").bind(now,now-600000),
  db.prepare("UPDATE commercial_fulfillment_v1 SET state='unknown',updated_at=? WHERE state='sending' AND updated_at<?").bind(now,now-600000),
  db.prepare("UPDATE commercial_fulfillment_v1 SET state='hold',updated_at=? WHERE state='pending' AND EXISTS(SELECT 1 FROM commercial_entitlement_v1 e WHERE e.draft_id=commercial_fulfillment_v1.draft_id AND e.state='hold')").bind(now)
 ]);
 const row=await db.prepare("SELECT i.*,d.id,d.name,d.country,d.message,d.email,d.lang FROM commercial_fulfillment_v1 f JOIN commercial_entitlement_v1 e ON e.payment_id=f.payment_id AND e.draft_id=f.draft_id JOIN commercial_invoice_v1 i ON i.payment_id=f.payment_id AND i.draft_id=f.draft_id JOIN commercial_reg_drafts_v1 d ON d.id=f.draft_id WHERE f.state='pending' AND e.state='eligible' AND i.state='quoted' ORDER BY f.created_at LIMIT 1").first();
 if(!row)return "empty";
 await db.prepare("CREATE TABLE IF NOT EXISTS bilingual_pdf_download_limit(slot INTEGER PRIMARY KEY CHECK(slot=1),last_request INTEGER NOT NULL)").run();
 const quota=await db.prepare("INSERT INTO bilingual_pdf_download_limit(slot,last_request) VALUES(1,?) ON CONFLICT(slot) DO UPDATE SET last_request=excluded.last_request WHERE bilingual_pdf_download_limit.last_request<=?").bind(now,now-60000).run();
 if(Number(quota.meta?.changes)!==1)return "render-rate-limited";
 const claim=await db.prepare("UPDATE commercial_fulfillment_v1 SET state='rendering',updated_at=? WHERE draft_id=? AND state='pending' AND EXISTS(SELECT 1 FROM commercial_entitlement_v1 e WHERE e.draft_id=commercial_fulfillment_v1.draft_id AND e.state='eligible')").bind(now,row.draft_id).run();
 if(Number(claim.meta?.changes)!==1)return "already-claimed";
 const reset=async(state)=>{await db.prepare("UPDATE commercial_fulfillment_v1 SET state=?,updated_at=? WHERE draft_id=? AND state='rendering' AND updated_at=?").bind(state,Date.now(),row.draft_id,now).run();return state;};
 let pdf;
 try{
  const observed=await humanityCommercialObserve(env,row);
  if(observed.entitlement==="hold")return await reset("hold");
  if(observed.decision!=="eligible")return await reset("pending");
  pdf=await humanityBrowserPDF(env,"bundle",row.lang,row,true);
  const fresh=await humanityCommercialObserve(env,row);
  if(fresh.entitlement==="hold")return await reset("hold");
  if(fresh.decision!=="eligible")return await reset("pending");
 }catch{return await reset("pending")}
 if(!humanityFulfillmentApproved(env))return await reset("pending");
 // Persist the exact rendered file before any email dispatch. Avoid oversized D1 rows.
 if(pdf.content.length>1000000)return await reset("review");
 try{
  await db.prepare("CREATE TABLE IF NOT EXISTS commercial_document_archive_v1(draft_id TEXT PRIMARY KEY,payment_id TEXT NOT NULL UNIQUE,pdf_base64 TEXT NOT NULL,created_at INTEGER NOT NULL)").run();
  await db.prepare("INSERT OR IGNORE INTO commercial_document_archive_v1(draft_id,payment_id,pdf_base64,created_at) SELECT f.draft_id,f.payment_id,?,? FROM commercial_fulfillment_v1 f JOIN commercial_entitlement_v1 e ON e.draft_id=f.draft_id AND e.payment_id=f.payment_id WHERE f.draft_id=? AND f.state='rendering' AND f.updated_at=? AND e.state='eligible'").bind(pdf.content,Date.now(),row.draft_id,now).run();
  const stored=await db.prepare("SELECT pdf_base64 FROM commercial_document_archive_v1 WHERE draft_id=? AND payment_id=?").bind(row.draft_id,row.payment_id).first();
  if(!stored?.pdf_base64)return await reset("review");
  pdf.content=stored.pdf_base64;
 }catch{return await reset("pending")}
 const send=await db.prepare("UPDATE commercial_fulfillment_v1 SET state='sending',updated_at=? WHERE draft_id=? AND state='rendering' AND updated_at=? AND EXISTS(SELECT 1 FROM commercial_entitlement_v1 e WHERE e.draft_id=commercial_fulfillment_v1.draft_id AND e.state='eligible')").bind(Date.now(),row.draft_id,now).run();
 if(Number(send.meta?.changes)!==1)return "held-or-claimed";
 let state="unknown";
 try{
  const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"humanity-commercial-fulfillment-"+row.payment_id},redirect:"manual",signal:AbortSignal.timeout(20000),body:JSON.stringify({from:sender,to:[row.email],subject:"The Book of Humanity - Your personal documents",text:row.lang==="ar"?"تم تأكيد شراء صفحتك. تجد الشهادة والصفحة والغلاف الشخصي في المرفق. إصدار الكتاب المشترك يخضع لشروط المشاركة وموعد الإصدار. مرجع الطلب: "+row.id:"Your page purchase has been verified. Attached are your certificate, personal page and cover. The shared edition is subject to the participation terms and release schedule. Order reference: "+row.id,attachments:[{filename:"Humanity-"+row.id+".pdf",content:pdf.content}]})});
  let data=null;try{data=await res.json()}catch{}
  if(res.ok&&typeof data?.id==="string"&&/^[a-zA-Z0-9-]{1,100}$/.test(data.id))state="accepted";
  else if(res.status>=400&&res.status<500&&res.status!==408&&res.status!==429)state="review";
  await db.prepare("CREATE TABLE IF NOT EXISTS commercial_mail_receipts_v1(draft_id TEXT PRIMARY KEY,provider_id TEXT,provider_http INTEGER NOT NULL,observed_at INTEGER NOT NULL)").run();
  await db.prepare("INSERT OR IGNORE INTO commercial_mail_receipts_v1(draft_id,provider_id,provider_http,observed_at) VALUES(?,?,?,?)").bind(row.draft_id,state==="accepted"?data.id:null,res.status,Date.now()).run();
 }catch{}
 await db.prepare("UPDATE commercial_fulfillment_v1 SET state=?,updated_at=? WHERE draft_id=? AND state='sending'").bind(state,Date.now(),row.draft_id).run();
 return state;
}
async function handleHumanityFulfillmentAdmin(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return new Response("Official domain required",{status:403});
 const page=(m="",status=200)=>pilotPage('<h2>طابور التسليم التجاري</h2><p>هذا المسار للمالك فقط. لا ينشئ فاتورة أو يحوّل أموالاً. التسليم التجاري: '+(humanityFulfillmentApproved(env)?"مفعّل":"مغلق")+'</p><p>'+esc(m)+'</p><form method="post" action="/fulfillment-admin">'+ownerField+'<button name="action" value="summary">قراءة حالة الطابور</button><p></p><button name="action" value="process">معالجة طلب مستحق واحد (عند التفعيل فقط)</button></form>',status);
 if(request.method==="GET")return page();
 if(request.method!=="POST"||request.headers.get("Origin")!==url.origin)return page("طلب غير صالح",403);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(!env.MAIL_TEST_TOKEN||token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return page("رمز غير صحيح",403);
 try{
  await humanityCommercialSchema(env.DB);await humanityCheckoutSchema(env.DB);
  if(form.get("action")==="process")return page("نتيجة المعالجة: "+await humanityFulfillNext(env));
  const rows=await env.DB.prepare("SELECT state,COUNT(*) AS total FROM commercial_fulfillment_v1 GROUP BY state").all();
  return page((rows.results||[]).map(r=>r.state+": "+r.total).join(" | ")||"لا توجد طلبات تجارية");
 }catch{return page("تعذر قراءة الحالة",503)}
}


// Customer-facing invoice layout. Live instructions additionally require explicit release.
// Provider status is checked every time before exposing an address; never show expired or partial invoices.
async function humanityCheckoutWeb(request,env,action="view"){
 const url=new URL(request.url),lang=url.searchParams.get("lang")==="ar"?"ar":"en",ar=lang==="ar",t=(en,a)=>esc(ar?a:en);
 const page=(body,status=200)=>new Response('<!doctype html><html lang="'+lang+'" dir="'+(ar?"rtl":"ltr")+'"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>The Book of Humanity | Checkout</title><style>*{box-sizing:border-box}body{background:#10151e;color:#f8f1e0;font:16px/1.8 system-ui;margin:0}main{max-width:650px;margin:auto;padding:22px}h1,a{color:#e5ca91}article{border:1px solid #a88b56;padding:20px;border-radius:12px}button{width:100%;padding:14px;margin-top:12px;border:0;border-radius:8px;background:#e5ca91;color:#10151e;font:700 16px system-ui}input{max-width:100%;font:inherit}code{display:block;overflow-wrap:anywhere;user-select:all;background:#1c2533;padding:12px}small{color:#bac4d0}</style><main><small>THE BOOK OF HUMANITY</small><h1>'+t("Your invoice","فاتورتك")+'</h1>'+body+'<p><a href="/"> '+t("Home","الرئيسية")+'</a></p></main></html>',{status,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Frame-Options":"DENY","X-Content-Type-Options":"nosniff","Referrer-Policy":"same-origin","X-Robots-Tag":"noindex, nofollow","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; script-src https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
 if(url.hostname!==officialHost)return page(t("Official domain required.","استخدم النطاق الرسمي."),403);
 if(!humanityCheckoutApproved(env)||env.HUMANITY_PAYMENT_INSTRUCTIONS!=="approved-instructions")return page(t("Checkout is closed. Do not send funds.","الدفع مغلق. لا ترسل أموالاً."),503);
 if(action==="create"){
  const response=await handleHumanityCommercialCheckout(request,env,"create"),data=await response.json();
  if(!response.ok&&data.status!=="invoice-already-exists")return page(t("Invoice could not be confirmed. Do not send funds; contact support.","لم يتأكد إصدار الفاتورة. لا ترسل أموالاً وتواصل مع الدعم."),response.status);
  return new Response(null,{status:303,headers:{Location:"/checkout?lang="+lang,"Cache-Control":"no-store"}});
 }
 if(request.method!=="GET")return page(t("Method not allowed.","طريقة غير مسموحة."),405);
 const cookie=(request.headers.get("Cookie")||"").match(/(?:^|;\s*)__Host-humanity_commercial=([a-f0-9]{64})(?:;|$)/);
 if(!cookie)return page(t("Verification session expired. Contact support for existing orders.","انتهت جلسة التحقق. تواصل مع الدعم للطلبات السابقة."),403);
 try{
  const hash=await hashCode(cookie[1]),db=env.DB,now=Date.now();
  const draft=await db.prepare("SELECT d.id FROM commercial_reg_drafts_v1 d JOIN commercial_reg_sessions_v1 s ON s.session_hash=d.session_hash WHERE d.session_hash=? AND s.state='verified' AND s.expires_at>=? AND d.terms_version=?").bind(hash,Math.floor(now/1000),String(env.HUMANITY_TERMS_VERSION)).first();
  if(!draft)return page(t("Verification required.","التحقق مطلوب."),403);
  await humanityCheckoutSchema(db);
  const row=await db.prepare("SELECT * FROM commercial_invoice_v1 WHERE draft_id=?").bind(draft.id).first();
  if(!row)return page('<article><p>'+t("Price: exactly 10 USDT (TRC20). Wallet or exchange fees may apply separately.","السعر: 10 USDT بالضبط (TRC20). قد تفرض المحفظة أو المنصة رسوماً منفصلة.")+'</p><form method="post" action="/checkout/create?lang='+lang+'"><label><input type="checkbox" name="confirm" value="yes" required> '+t("Create my unique invoice.","أنشئ فاتورتي المستقلة.")+'</label>'+checkoutChallenge("commercial_invoice")+'<button>'+t("Create invoice","إنشاء الفاتورة")+'</button></form></article>');
  if(row.state!=="quoted")return page(t("Invoice requires manual review. Do not pay.","الفاتورة تحتاج مراجعة. لا تدفع."),409);
  const claim=await db.prepare("UPDATE commercial_invoice_v1 SET last_check=? WHERE draft_id=? AND last_check<=?").bind(now,draft.id,now-15000).run();
  if(Number(claim.meta?.changes)!==1)return page(t("Status checked recently. Do not repeat a transfer.","تم فحص الحالة مؤخراً. لا تكرر التحويل."),429);
  const observed=await humanityCommercialObserve(env,row);
  const status=await npLiveRequest(env,"payment/"+encodeURIComponent(row.payment_id));
  const remote=status.data;
  const eligible=observed.decision==="eligible"&&observed.entitlement==="eligible";
  const payable=status.ok&&npSettlement(row,remote)==="pending"&&remote.payment_status==="waiting"&&npMicro(remote.actually_paid)===0&&observed.entitlement==="not-issued"&&now-row.created_at<600000;
  const delivery=await db.prepare("SELECT state FROM commercial_fulfillment_v1 WHERE draft_id=?").bind(draft.id).first();
  let body='<article><p>'+t("Order reference","مرجع الطلب")+': <code dir="ltr">'+esc(draft.id)+'</code></p>';
  if(eligible)body+='<p>'+t("Payment verified. Your documents are queued for delivery. Do not pay again.","تم تأكيد الدفع. وثائقك في طابور التسليم. لا تدفع مجدداً.")+'</p><p>'+t("Delivery","التسليم")+': '+esc(delivery?.state||"pending")+'</p>';
  else if(payable)body+='<p>'+t("Send exactly 10 USDT using TRON (TRC20) only. Use any compatible wallet or exchange. No wallet signature is required.","حوّل 10 USDT بالضبط عبر شبكة TRON (TRC20) فقط. استخدم أي محفظة أو منصة متوافقة. لا يلزم توقيع المحفظة.")+'</p><code dir="ltr">'+esc(row.pay_address)+'</code><p>'+t("Before sending, verify network, amount and invoice validity. Do not reuse this address or send a second payment.","قبل التحويل تحقق من الشبكة والمبلغ وصلاحية الفاتورة. لا تعد استخدام العنوان أو التحويل مرتين.")+'</p>';
  else body+='<p>'+t("Payment status requires confirmation or review. Do not send or repeat funds.","حالة الدفع تحتاج تأكيداً أو مراجعة. لا ترسل أو تكرر التحويل.")+'</p>';
  return page(body+'</article><p><a href="/checkout?lang='+lang+'">'+t("Refresh status","تحديث الحالة")+'</a></p><p><a href="mailto:support@onehumanitybook.com">'+t("Contact support","تواصل مع الدعم")+'</a></p>');
 }catch{return page(t("Checkout unavailable. Do not send funds.","الدفع غير متاح. لا ترسل أموالاً."),503)}
}


// Staged direct fulfillment. No execution until the entire direct checkout is approved.
// A provider timeout is treated as unknown, not retried automatically.
function humanityDirectFulfillmentApproved(env){return false;}
async function humanityDirectFulfillNext(env){
 if(!humanityDirectFulfillmentApproved(env))return "closed";
 const db=env.DB,now=Date.now();
 await initDirectLedger(db);
 await db.batch([
  db.prepare("CREATE TABLE IF NOT EXISTS direct_document_archive_v16(slot INTEGER PRIMARY KEY REFERENCES direct_invoices_v16(slot),pdf_base64 TEXT NOT NULL,created_at INTEGER NOT NULL)"),
  db.prepare("CREATE TABLE IF NOT EXISTS direct_mail_receipts_v16(slot INTEGER PRIMARY KEY REFERENCES direct_invoices_v16(slot),provider_id TEXT NOT NULL,observed_at INTEGER NOT NULL)"),
  db.prepare("UPDATE direct_delivery_v16 SET state='pending',updated_at=? WHERE state='rendering' AND updated_at<? AND EXISTS(SELECT 1 FROM direct_invoices_v16 i WHERE i.slot=direct_delivery_v16.slot AND i.state='paid')").bind(now,now-600000),
  db.prepare("UPDATE direct_delivery_v16 SET state='unknown',updated_at=? WHERE state='sending' AND updated_at<?").bind(now,now-600000),
  db.prepare("UPDATE direct_delivery_v16 SET state='hold',updated_at=? WHERE state IN ('pending','rendering') AND EXISTS(SELECT 1 FROM direct_invoices_v16 i WHERE i.slot=direct_delivery_v16.slot AND i.state<>'paid')").bind(now)
 ]);
 const row=await db.prepare("SELECT f.slot,d.id,d.name,d.country,d.message,d.email,d.lang FROM direct_delivery_v16 f JOIN direct_invoices_v16 i ON i.slot=f.slot JOIN direct_verified_drafts_v16 d ON d.id=i.draft_id WHERE f.state='pending' AND i.state='paid' ORDER BY f.created_at LIMIT 1").first();
 if(!row)return "empty";
 const claim=await db.prepare("UPDATE direct_delivery_v16 SET state='rendering',updated_at=? WHERE slot=? AND state='pending' AND EXISTS(SELECT 1 FROM direct_invoices_v16 i WHERE i.slot=direct_delivery_v16.slot AND i.state='paid')").bind(now,row.slot).run();
 if(Number(claim.meta?.changes)!==1)return "claimed";
 const reset=async state=>{await db.prepare("UPDATE direct_delivery_v16 SET state=?,updated_at=? WHERE slot=? AND state='rendering' AND updated_at=?").bind(state,Date.now(),row.slot,now).run();return state;};
 let stored;
 try{
  stored=await db.prepare("SELECT pdf_base64 FROM direct_document_archive_v16 WHERE slot=?").bind(row.slot).first();
  if(!stored){
   const pdf=await humanityBrowserPDF(env,"bundle",row.lang,row,true);
   if(pdf.content.length>1000000)return await reset("review");
   await db.prepare("INSERT OR IGNORE INTO direct_document_archive_v16(slot,pdf_base64,created_at) SELECT f.slot,?,? FROM direct_delivery_v16 f JOIN direct_invoices_v16 i ON i.slot=f.slot WHERE f.slot=? AND f.state='rendering' AND f.updated_at=? AND i.state='paid'").bind(pdf.content,Date.now(),row.slot,now).run();
   stored=await db.prepare("SELECT pdf_base64 FROM direct_document_archive_v16 WHERE slot=?").bind(row.slot).first();
  }
  if(!stored?.pdf_base64)return await reset("hold");
 }catch{return await reset("review")}
 if(!humanityDirectFulfillmentApproved(env))return await reset("pending");
 const send=await db.prepare("UPDATE direct_delivery_v16 SET state='sending',updated_at=? WHERE slot=? AND state='rendering' AND updated_at=? AND EXISTS(SELECT 1 FROM direct_invoices_v16 i WHERE i.slot=direct_delivery_v16.slot AND i.state='paid')").bind(Date.now(),row.slot,now).run();
 if(Number(send.meta?.changes)!==1)return "held-or-claimed";
 let state="unknown";
 try{
  const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"humanity-direct-fulfillment-"+row.id},redirect:"manual",signal:AbortSignal.timeout(20000),body:JSON.stringify({from:sender,to:[row.email],subject:"The Book of Humanity - Your personal documents",text:row.lang==="ar"?"تم تأكيد الدفع. تجد وثائق المشاركة الشخصية في المرفق. إدراج المشاركة في الإصدار المشترك يخضع لشروط النشر. لا تمنح المشاركة أي عوائد مالية.":"Payment verified. Your personal participation documents are attached. Inclusion in the shared edition is subject to publication terms. Participation confers no financial returns.",attachments:[{filename:"Humanity-"+row.id+".pdf",content:stored.pdf_base64}]})});
  let data=null;try{data=await res.json()}catch{}
  if(res.ok&&typeof data?.id==="string"&&/^[a-zA-Z0-9-]{1,100}$/.test(data.id)){
   await db.prepare("INSERT OR IGNORE INTO direct_mail_receipts_v16(slot,provider_id,observed_at) VALUES(?,?,?)").bind(row.slot,data.id,Date.now()).run();state="accepted";
  }else if(res.status>=400&&res.status<500&&res.status!==408&&res.status!==429)state="review";
 }catch{}
 await db.prepare("UPDATE direct_delivery_v16 SET state=?,updated_at=? WHERE slot=? AND state='sending'").bind(state,Date.now(),row.slot).run();
 return state;
}

function humanitySharedFulfillmentApproved(env){return bookReleaseState(env).serviceOpen;}
async function humanitySharedFulfillNext(env){
 if(!humanitySharedFulfillmentApproved(env))return "closed";
 const db=env.DB,now=Date.now();
 await initDirectLedger(db);await initShared(db);
 await bindBookReceiver(db,env);
 await db.batch([
  db.prepare("CREATE TABLE IF NOT EXISTS shared_document_archive_v16(invoice_id TEXT PRIMARY KEY REFERENCES shared_invoices_v16(id),pdf_base64 TEXT NOT NULL,created_at INTEGER NOT NULL)"),
  db.prepare("CREATE TABLE IF NOT EXISTS shared_mail_receipts_v16(invoice_id TEXT PRIMARY KEY REFERENCES shared_invoices_v16(id),provider_id TEXT NOT NULL,observed_at INTEGER NOT NULL)"),
  db.prepare("UPDATE shared_delivery_v16 SET state='pending',updated_at=? WHERE state='rendering' AND updated_at<? AND EXISTS(SELECT 1 FROM shared_invoices_v16 i WHERE i.id=shared_delivery_v16.invoice_id AND i.state='paid')").bind(now,now-600000),
  db.prepare("UPDATE shared_delivery_v16 SET state='unknown',updated_at=? WHERE state='sending' AND updated_at<?").bind(now,now-600000),
  db.prepare("UPDATE shared_delivery_v16 SET state='hold',updated_at=? WHERE state IN ('pending','rendering') AND EXISTS(SELECT 1 FROM shared_invoices_v16 i WHERE i.id=shared_delivery_v16.invoice_id AND i.state<>'paid')").bind(now)
 ]);
 const row=await db.prepare("SELECT f.invoice_id,d.id,d.name,d.country,d.message,d.email,d.lang FROM shared_delivery_v16 f JOIN shared_invoices_v16 i ON i.id=f.invoice_id JOIN direct_verified_drafts_v16 d ON d.id=i.id WHERE f.state='pending' AND i.state='paid' ORDER BY f.created_at LIMIT 1").first();
 if(!row)return "empty";
 const claim=await db.prepare("UPDATE shared_delivery_v16 SET state='rendering',updated_at=? WHERE invoice_id=? AND state='pending' AND EXISTS(SELECT 1 FROM shared_invoices_v16 i WHERE i.id=shared_delivery_v16.invoice_id AND i.state='paid')").bind(now,row.invoice_id).run();
 if(Number(claim.meta?.changes)!==1)return "claimed";
 const reset=async state=>{await db.prepare("UPDATE shared_delivery_v16 SET state=?,updated_at=? WHERE invoice_id=? AND state='rendering' AND updated_at=?").bind(state,Date.now(),row.invoice_id,now).run();return state;};
 let stored;
 try{
  stored=await db.prepare("SELECT pdf_base64 FROM shared_document_archive_v16 WHERE invoice_id=?").bind(row.invoice_id).first();
  if(!stored){
   const pdf=await humanityBrowserPDF(env,"bundle",row.lang,row,true);
   if(pdf.content.length>1000000)return await reset("review");
   await db.prepare("INSERT OR IGNORE INTO shared_document_archive_v16(invoice_id,pdf_base64,created_at) SELECT f.invoice_id,?,? FROM shared_delivery_v16 f JOIN shared_invoices_v16 i ON i.id=f.invoice_id WHERE f.invoice_id=? AND f.state='rendering' AND f.updated_at=? AND i.state='paid'").bind(pdf.content,Date.now(),row.invoice_id,now).run();
   stored=await db.prepare("SELECT pdf_base64 FROM shared_document_archive_v16 WHERE invoice_id=?").bind(row.invoice_id).first();
  }
  if(!stored?.pdf_base64)return await reset("hold");
 }catch{return await reset("review")}
 if(!humanitySharedFulfillmentApproved(env))return await reset("pending");
 const send=await db.prepare("UPDATE shared_delivery_v16 SET state='sending',updated_at=? WHERE invoice_id=? AND state='rendering' AND updated_at=? AND EXISTS(SELECT 1 FROM shared_invoices_v16 i WHERE i.id=shared_delivery_v16.invoice_id AND i.state='paid')").bind(Date.now(),row.invoice_id,now).run();
 if(Number(send.meta?.changes)!==1)return "held-or-claimed";
 let state="unknown";
 try{
  const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"humanity-shared-fulfillment-"+row.id},redirect:"manual",signal:AbortSignal.timeout(20000),body:JSON.stringify({from:sender,to:[row.email],subject:"The Book of Humanity - Your personal documents",text:row.lang==="ar"?"تم تأكيد الدفع. تجد وثائق المشاركة الشخصية في المرفق. إدراج المشاركة في الإصدار المشترك يخضع لشروط النشر. لا تمنح المشاركة أي عوائد مالية.":"Payment verified. Your personal participation documents are attached. Inclusion in the shared edition is subject to publication terms. Participation confers no financial returns.",attachments:[{filename:"Humanity-"+row.id+".pdf",content:stored.pdf_base64}]})});
  let data=null;try{data=await res.json()}catch{}
  if(res.ok&&typeof data?.id==="string"&&/^[a-zA-Z0-9-]{1,100}$/.test(data.id)){
   await db.prepare("INSERT OR IGNORE INTO shared_mail_receipts_v16(invoice_id,provider_id,observed_at) VALUES(?,?,?)").bind(row.invoice_id,data.id,Date.now()).run();state="accepted";
  }else if(res.status>=400&&res.status<500&&res.status!==408&&res.status!==429)state="review";
 }catch{}
 await db.prepare("UPDATE shared_delivery_v16 SET state=?,updated_at=? WHERE invoice_id=? AND state='sending'").bind(state,Date.now(),row.invoice_id).run();
 return state;
}

// Shared reconciliation remains hard closed until the commercial channel is approved.
function humanitySharedReconcileApproved(env){return bookReleaseState(env).serviceOpen;}
async function humanitySharedReconcileNext(env){
 if(!humanitySharedReconcileApproved(env))return "closed";
 if(!env.DB||!env.TRON_GRID_API_KEY)return "configuration";
 const start=Date.parse(env.HUMANITY_CAMPAIGN_START_UTC||"");
 if(!Number.isSafeInteger(start)||start<0)return "configuration";
 await initDirectLedger(env.DB);await initShared(env.DB);
 const receiver=await bindBookReceiver(env.DB,env);
 return scanOne(env.DB,{start,receiver,leaseId:randomHex(32),fetchPage:async url=>{
  const r=await fetch(url,{headers:{"TRON-PRO-API-KEY":env.TRON_GRID_API_KEY,"Accept":"application/json"},redirect:"error",signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error("index-unavailable");return r.json();
 },fetchReceipt:txid=>fetchSolidReceipt(txid,env)});
}

// Reconcile already-created invoices independently of the sales switch.
// Never create new invoices or move funds from this background handler.
async function humanityReconcileOne(env){
 if(!env.DB||!env.NOWPAYMENTS_API_KEY||env.HUMANITY_RECONCILIATION_OPEN!=="approved-reconciliation")return "closed";
 await humanityCommercialSchema(env.DB);await humanityCheckoutSchema(env.DB);
 const now=Date.now(),db=env.DB;
 const row=await db.prepare("SELECT i.* FROM commercial_invoice_v1 i LEFT JOIN commercial_entitlement_v1 e ON i.payment_id=e.payment_id WHERE i.state='quoted' AND i.last_check<? AND (e.payment_id IS NULL OR (e.state='eligible' AND e.observed_at<?)) AND i.created_at>=? ORDER BY i.last_check ASC LIMIT 1").bind(now-60000,now-3600000,now-30*86400000).first();
 if(!row)return "empty";
 const claim=await db.prepare("UPDATE commercial_invoice_v1 SET last_check=? WHERE draft_id=? AND last_check=?").bind(now,row.draft_id,row.last_check).run();
 if(Number(claim.meta?.changes)!==1)return "claimed";
 return (await humanityCommercialObserve(env,row)).decision;
}
// Owner-only review dashboard. A public txid or screenshot is not evidence of ownership.
// Settlement remains disabled pending approved process and independent platform verification.
function humanityExchangeReviewApproved(env){return false;}
async function humanityExchangeReviewAdmin(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return new Response("Official domain required",{status:403});
 const formHTML='<form method="post" action="/exchange-review-admin">'+ownerField+'<button>عرض طلبات مراجعة المنصات</button></form>';
 if(request.method==="GET")return pilotPage('<h2>مراجعة دفعات منصات التداول</h2><p>عرض خاص بالمالك، لا ينشئ دفعات أو تحويلات. يجب التحقق من إثبات السحب من مصدر مستقل قبل أي اعتماد.</p>'+formHTML);
 if(request.method!=="POST"||request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site")return pilotPage("طلب غير صالح",403);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24||token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return pilotPage("رمز غير صحيح",403);
 try{
  await initDirectLedger(env.DB);await initShared(env.DB);await initExchangeReview(env.DB);
  let result="";
  if(form.get("action")==="approve"){
   if(!humanityExchangeReviewApproved(env))return pilotPage("اعتماد الدفعات مغلق.",503);
   if(form.get("independent_evidence")!=="verified")return pilotPage("لا اعتماد دون التحقق المستقل من إثبات السحب.",400);
   result=await approveExchangeReview(env.DB,{invoiceId:String(form.get("invoice")||""),eventId:String(form.get("event")||""),evidenceDigest:String(form.get("digest")||"")});
  }
  const rows=await exchangeReviewQueue(env.DB);
  const body=rows.map(r=>'<article><p>الفاتورة: <b dir="ltr">'+esc(r.invoice_id)+'</b></p><p>المنصة: '+esc(r.provider)+'</p><p>مرجع السحب: <b dir="ltr">'+esc(r.withdrawal_ref)+'</b></p><p>المعاملة: <b dir="ltr">'+esc(r.txid)+'</b></p><p>سجل التحويل المطابق: <b dir="ltr">'+esc(r.event_id||"not matched")+'</b></p><p>الحالة: '+esc(r.invoice_state)+'</p></article>').join("");
  const approvalForm=humanityExchangeReviewApproved(env)?'<form method="post" action="/exchange-review-admin">'+ownerField+'<input type="hidden" name="action" value="approve"><label>مرجع الفاتورة<input name="invoice" dir="ltr" maxlength="36" required></label><label>مرجع سجل التحويل (TXID:index)<input name="event" dir="ltr" maxlength="73" required></label><label>بصمة SHA-256 لدليل السحب الذي جرى التحقق منه من مصدر مستقل<input name="digest" dir="ltr" minlength="64" maxlength="64" required></label><label><input type="checkbox" name="independent_evidence" value="verified" required> تحققت من الدليل من مصدر مستقل، وليس من صورة إيصال أو رقم معاملة فقط، ومن ارتباطه بصاحب الفاتورة.</label><button>اعتماد الدفعة المطابقة مرة واحدة</button></form>':"<p>اعتماد الدفعات التجارية مغلق.</p>";
  return pilotPage('<h2>طلبات مراجعة المنصات</h2><p>'+esc(result)+'</p><p>عدد الطلبات المعروضة: '+rows.length+' (حد العرض 30). لا يُثبت رقم المعاملة أو صورة الشاشة ملكية الدفعة.</p>'+body+formHTML+approvalForm);
 }catch{return pilotPage("تعذر عرض طلبات المراجعة.",503)}
}

// Staged authenticated document recovery, independent of checkout and mail delivery state.
// Buyer reading is separately gated until terms, edition release and delivery are approved.
function humanityEditionAccessApproved(env){return false;}
async function humanityBuyerEdition(request,env){
 const url=new URL(request.url),ar=url.searchParams.get("lang")==="ar",lang=ar?"ar":"en",t=(en,a)=>esc(ar?a:en);
 const page=(body,status=200)=>new Response(request.method==="HEAD"?null:'<!doctype html><html lang="'+lang+'" dir="'+(ar?"rtl":"ltr")+'"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>The Book of Humanity</title><style>body{margin:0;background:#10151e;color:#f8f1e0;font:16px/1.7 system-ui}main{max-width:760px;margin:auto;padding:24px}h1,h2,a{color:#e5ca91}article{border-bottom:1px solid #b99a60;padding:22px 0;overflow-wrap:anywhere}article p{white-space:pre-wrap}</style><main><h1>'+t("The Book of Humanity — Shared edition","كتاب البشرية — الإصدار المشترك")+'</h1>'+body+'<p><a href="/documents?lang='+lang+'">'+t("Verify purchase email","تحقق من بريد الشراء")+'</a></p></main></html>',{status,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","X-Robots-Tag":"noindex,nofollow","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"}});
 if(url.hostname!==officialHost)return page("",403);
 if(!humanityEditionAccessApproved(env))return page(t("Shared edition access is not open yet.","إتاحة الإصدار المشترك لم تبدأ بعد."),503);
 if(!["GET","HEAD"].includes(request.method))return page("",405);
 const cookie=(request.headers.get("Cookie")||"").match(/(?:^|;\s*)__Host-humanity_edition=([a-f0-9]{64})(?:;|$)/);
 if(!cookie)return page(t("Verify your purchase email first.","تحقق من بريد الشراء أولاً."),403);
 try{
  const db=env.DB;await initEdition(db);await initEditionAccess(db);
  const p=await buyerEditionPage(db,{id:await hashCode(cookie[1]),after:Number(url.searchParams.get("after")||0)});
  if(!p)return page(t("Access expired or unavailable.","انتهت صلاحية الوصول أو أنه غير متاح."),403);
  if(p.state==="not-released")return page(t("The shared edition has not been released.","لم يصدر الكتاب المشترك بعد."));
  return page('<p>'+t("Total entries: ","عدد المشاركات: ")+p.total+'</p>'+p.entries.map(e=>'<article dir="auto"><h2>'+e.position+'. '+esc(e.name)+'</h2><p>'+esc(e.country)+'</p><p>'+esc(e.message)+'</p></article>').join("")+(p.next!==null?'<p><a href="/shared-edition?lang='+lang+'&after='+p.next+'">'+t("Next page","الصفحة التالية")+'</a></p>':"")+'<p><small>SHA-256: <span dir="ltr" style="overflow-wrap:anywhere">'+esc(p.sha256)+'</span></small></p>');
 }catch{return page(t("Temporarily unavailable.","غير متاح مؤقتاً."),503)}
}

function humanityDocumentRecoveryApproved(env){return bookReleaseState(env).serviceOpen;}
async function humanityDocumentRecovery(request,env,action="view"){
 const url=new URL(request.url),lang=url.searchParams.get("lang")==="ar"?"ar":"en",ar=lang==="ar",t=(en,a)=>esc(ar?a:en);
 const page=(body,status=200,cookie="")=>{
  const headers=new Headers({"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store","X-Frame-Options":"DENY","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex,nofollow","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; script-src https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"});
  if(cookie)headers.set("Set-Cookie","__Host-humanity_recovery="+cookie+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=600");
  return new Response(request.method==="HEAD"?null:'<!doctype html><html lang="'+lang+'" dir="'+(ar?"rtl":"ltr")+'"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>The Book of Humanity | Documents</title><style>*{box-sizing:border-box}body{background:#10151e;color:#f8f1e0;font:16px/1.7 system-ui;margin:0}main{max-width:620px;margin:auto;padding:24px}h1,a{color:#e5ca91}label{display:block;margin:12px 0}input,button{display:block;width:100%;padding:12px;font:inherit;border-radius:8px}input{background:#18212d;color:white;border:1px solid #8090a0}button{background:#e5ca91;border:0;font-weight:700;margin-top:16px}</style><main><small>THE BOOK OF HUMANITY</small><h1>'+t("Recover your documents","استرجاع وثائقك")+'</h1>'+body+'<p><a href="/">'+t("Home","الرئيسية")+'</a></p></main></html>',{status,headers});
 };
 const startForm='<form method="post" action="/documents/start?lang='+lang+'"><label>'+t("Order reference","رقم مرجع الطلب")+'<input name="invoice" maxlength="36" dir="ltr" required></label><label>'+t("Verified purchase email","البريد الموثق للشراء")+'<input name="email" type="email" maxlength="254" dir="ltr" required></label>'+checkoutChallenge("document_recovery_start")+'<button>'+t("Request code","اطلب رمزاً")+'</button></form>';
 const verifyForm='<p>'+t("If this order is eligible, a code will be sent to its verified email. Check your inbox and spam folder.","إذا كان الطلب مؤهلاً، سيُرسل رمز إلى بريده الموثق. افحص الوارد والرسائل غير المرغوبة.")+'</p><form method="post" action="/documents/verify?lang='+lang+'"><label>'+t("Eight-digit code","رمز من ثمانية أرقام")+'<input name="code" pattern="[0-9]{8}" inputmode="numeric" maxlength="8" autocomplete="one-time-code" dir="ltr" required></label>'+checkoutChallenge("document_recovery_verify")+'<button>'+t("Download your PDF","تنزيل ملف PDF")+'</button>'+(humanityEditionAccessApproved(env)?'<button name="destination" value="edition">'+t("Read shared edition","قراءة الإصدار المشترك")+'</button>':"")+'</form>';
 if(url.hostname!==officialHost)return page(t("Official domain required.","استخدم النطاق الرسمي."),403);
 if(!humanityDocumentRecoveryApproved(env))return page(t("Document recovery is not open yet.","استرجاع الوثائق غير متاح بعد."),503);
 if(action==="view")return ["GET","HEAD"].includes(request.method)?page(startForm):page("",405);
 if(request.method!=="POST"||request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site")return page("",403);
 if(!env.DB||!env.RESEND_API_KEY||String(env.HUMANITY_REGISTRATION_SECRET||"").length<32)return page(t("Temporarily unavailable.","غير متاح مؤقتاً."),503);
 const form=await smallForm(request);if(!form)return page(startForm,400);
 if(!(await verifyTurnstile(request,env,form.get("cf-turnstile-response")||"",action==="start"?"document_recovery_start":"document_recovery_verify")).ok)return page(t("Security check failed.","تعذر التحقق الأمني."),403);
 const db=env.DB,secret=env.HUMANITY_REGISTRATION_SECRET,now=Date.now();
 try{
  await initDirectLedger(db);await initShared(db);await initRecovery(db);
  if(action==="start"){
   const invoiceId=String(form.get("invoice")||"").trim(),email=String(form.get("email")||"").trim().toLowerCase(),ip=request.headers.get("CF-Connecting-IP");
   if(!ip)return page("",403);
   const raw=randomHex(32),id=await hashCode(raw),code=registrationCode(),codeHash=await registrationDigest(secret,"recovery:"+id,code),ipHash=await registrationDigest(secret,"recovery-ip",ip);
   let buyer=null;
   if(uuidFormat.test(invoiceId)&&email.length<=254)buyer=await reserveRecovery(db,{id,invoiceId,email,codeHash,ipHash,now});
   if(buyer){
    let accepted=false;try{const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"humanity-recovery-"+id},redirect:"error",signal:AbortSignal.timeout(10000),body:JSON.stringify({from:sender,to:[buyer.email],subject:"The Book of Humanity - Document recovery code",text:buyer.lang==="ar"?"رمز استرجاع الوثائق: "+code+" (صالح لمدة عشر دقائق).":"Document recovery code: "+code+" (valid for ten minutes)."})});accepted=res.ok;}catch{}
    await markRecoverySent(db,id,accepted);
   }
   return page(verifyForm,200,raw);
  }
  if(action!=="verify")return page("",400);
  const cookie=(request.headers.get("Cookie")||"").match(/(?:^|;\s*)__Host-humanity_recovery=([a-f0-9]{64})(?:;|$)/),code=String(form.get("code")||"");
  if(!cookie||!/^\d{8}$/.test(code))return page(verifyForm,403);
  const id=await hashCode(cookie[1]),codeHash=await registrationDigest(secret,"recovery:"+id,code),doc=await consumeRecovery(db,{id,codeHash,now});
  if(!doc)return page(t("Invalid, expired or unavailable code. Request a new code if needed.","رمز غير صالح أو منتهي أو غير متاح. اطلب رمزاً جديداً عند الحاجة.")+verifyForm,403);
  if(form.get("destination")==="edition"){
   if(!humanityEditionAccessApproved(env))return page(t("Shared edition access is not open yet.","إتاحة الإصدار المشترك لم تبدأ بعد."),503);
   await initEditionAccess(db);const raw=randomHex(32),granted=await grantEditionAccess(db,{id:await hashCode(raw),recoveryId:id,codeHash,now});
   if(!granted)return page(t("Request a new code.","اطلب رمزاً جديداً."),403);
   const headers=new Headers({"Location":"/shared-edition?lang="+lang,"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"});
   headers.append("Set-Cookie","__Host-humanity_edition="+raw+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=1800");
   headers.append("Set-Cookie","__Host-humanity_recovery=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0");
   return new Response(null,{status:303,headers});
  }
  const binary=atob(doc.pdf_base64),bytes=Uint8Array.from(binary,x=>x.charCodeAt(0));
  if(bytes.length<1024||bytes.length>1000000||String.fromCharCode(...bytes.slice(0,5))!=="%PDF-")throw Error("archive");
  return new Response(bytes,{headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="Humanity-'+doc.invoice_id+'.pdf"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex,nofollow","Referrer-Policy":"no-referrer","Set-Cookie":"__Host-humanity_recovery=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0"}});
 }catch{return page(t("Temporarily unavailable.","غير متاح مؤقتاً."),503)}
}

// Receipts are private evidence, not entitlement. All public payment gates stay closed.
function humanityReceiptIntakeApproved(env){return false;}
async function humanityReceiptIntake(request,env){
 const url=new URL(request.url),ar=url.searchParams.get("lang")==="ar",lang=ar?"ar":"en";
 const page=(message,status=200)=>new Response('<!doctype html><html lang="'+lang+'" dir="'+(ar?"rtl":"ltr")+'"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Receipt review</title><main><h1>'+esc(message)+'</h1><p><a href="/shared-checkout?lang='+lang+'">'+(ar?"العودة":"Return")+'</a></p></main>',{status,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'"}});
 if(url.hostname!==officialHost||request.method!=="POST"||request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site")return page("Invalid request",403);
 if(!humanityReceiptIntakeApproved(env))return page(ar?"استلام الإيصالات غير مفتوح بعد":"Receipt intake is not open yet",503);
 const cookie=(request.headers.get("Cookie")||"").match(/(?:^|;\s*)__Host-humanity_commercial=([a-f0-9]{64})(?:;|$)/);
 const ct=request.headers.get("Content-Type")||"";
 if(!cookie||!ct.startsWith("multipart/form-data;")||Number(request.headers.get("Content-Length")||0)>450000)return page("Invalid receipt",400);
 try{
  const db=env.DB,now=Date.now(),sessionHash=await hashCode(cookie[1]);
  const draft=await db.prepare("SELECT i.id FROM shared_invoices_v16 i JOIN direct_verified_drafts_v16 d ON d.id=i.id JOIN direct_reg_sessions_v16 s ON s.session_hash=d.session_hash WHERE d.session_hash=? AND s.state='verified' AND s.expires_at>=? AND d.terms_version=?").bind(sessionHash,Math.floor(now/1000),String(env.HUMANITY_TERMS_VERSION||"")).first();
  if(!draft)return page(ar?"تحقق من بريدك أولاً":"Email verification required",403);
  const reader=request.body?.getReader();if(!reader)return page("Invalid upload",400);
  let count=0,parts=[];while(true){const {done,value}=await reader.read();if(done)break;count+=value.byteLength;if(count>450000){await reader.cancel();return page("Upload too large",413)}parts.push(value)}
  const bytes=new Uint8Array(count);let pos=0;for(const p of parts){bytes.set(p,pos);pos+=p.length}
  const form=await new Response(bytes,{headers:{"Content-Type":ct}}).formData();
  if(!(await verifyTurnstile(request,env,form.get("cf-turnstile-response")||"","receipt_intake")).ok)return page("Security check failed",403);
  const txid=String(form.get("txid")||"").trim().toLowerCase(),file=form.get("receipt"),provider=String(form.get("provider")||"").trim(),withdrawalRef=String(form.get("withdrawal_ref")||"").trim();
  if((provider||withdrawalRef)&&(!/^[a-z0-9][a-z0-9 ._-]{1,39}$/i.test(provider)||!/^[a-z0-9._:-]{3,128}$/i.test(withdrawalRef)))return page("Provide both exchange name and withdrawal reference, or leave both empty",400);
  if(!hex64(txid)||!file||typeof file.arrayBuffer!=="function"||file.size>MAX_RECEIPT_BYTES)return page("Invalid receipt or transaction ID",400);
  const img=new Uint8Array(await file.arrayBuffer()),mime=receiptType(img);if(!mime||file.type!==mime)return page("Use JPEG or PNG only",400);
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",img)),x=>x.toString(16).padStart(2,"0")).join("");
  let binary="";for(let i=0;i<img.length;i+=8192)binary+=String.fromCharCode(...img.subarray(i,i+8192));
  const receiver=await bindBookReceiver(db,env);
  await initReceiptIntake(db);
  const result=await submitReceipt(db,{invoiceId:draft.id,txid,digest,mime,base64:btoa(binary),now});
  if(!result.serial)return page(ar?"الإيصال يحتاج مراجعة":"Receipt requires review",409);
  // Register exchange claim and inspect the confirmed chain receipt. Image alone grants nothing.
  if(provider&&withdrawalRef)await submitExchangeClaim(db,{invoiceId:draft.id,txid,provider,withdrawalRef,now});
  try{const chain=await fetchSolidReceipt(txid,env),events=extractSharedEvents(chain,txid,receiver.hex);if(events.length<=100)for(const event of events)await recordSharedEvent(db,event,now);}catch{}
  return page((ar?"تم استلام الإيصال للمراجعة فقط. رقم المتابعة: H-":"Receipt received for review only. Tracking reference: H-")+String(result.serial).padStart(9,"0"));
 }catch{return page("Receipt service unavailable",503)}
}
async function humanityReceiptAlertNext(env){
 if(!humanityReceiptIntakeApproved(env)||!env.DB||!env.RESEND_API_KEY||!env.MAIL_TEST_TO)return "closed";
 await initReceiptIntake(env.DB);const row=await claimReceiptAlert(env.DB,Date.now());if(!row)return "empty";
 let state="unknown";
 try{const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"humanity-receipt-alert-"+row.serial},redirect:"error",signal:AbortSignal.timeout(10000),body:JSON.stringify({from:sender,to:[env.MAIL_TEST_TO],subject:"Humanity receipt review H-"+String(row.serial).padStart(9,"0"),text:"A receipt is queued for private review. No payment approval is implied. Open the official owner dashboard: https://onehumanitybook.com/receipt-review-admin. Do not send funds or approve solely from a receipt image."})});let j=null;try{j=await res.json()}catch{}if(res.ok&&typeof j?.id==="string")state="accepted";else if(res.status>=400&&res.status<500&&res.status!==408&&res.status!==429)state="review";}catch{}
 await finishReceiptAlert(env.DB,row.serial,state,Date.now());return state;
}
async function humanityReceiptReviewAdmin(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return pilotPage("Official domain required",403);
 const formHTML='<form method="post" action="/receipt-review-admin">'+ownerField+'<label>رقم الإيصال للتنزيل (اختياري)<input name="serial" type="number" min="1"></label><button>عرض سجل الإيصالات أو تنزيل الإيصال</button></form>';
 if(request.method==="GET")return pilotPage("<h2>مراجعة الإيصالات الخاصة</h2>"+formHTML);
 if(request.method!=="POST"||request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site")return pilotPage("Invalid request",403);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24||token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return pilotPage("Invalid owner token",403);
 try{
  await initDirectLedger(env.DB);await initShared(env.DB);await initReceiptIntake(env.DB);
  const n=String(form.get("serial")||"");if(n){
   if(!/^\d{1,12}$/.test(n))return pilotPage("Invalid serial",400);
   const row=await env.DB.prepare("SELECT mime,image_base64 FROM receipt_intake_v16 WHERE serial=?").bind(Number(n)).first();if(!row)return pilotPage("Not found",404);
   const bytes=Uint8Array.from(atob(row.image_base64),x=>x.charCodeAt(0));if(receiptType(bytes)!==row.mime)throw Error("invalid image");
   return new Response(bytes,{headers:{"Content-Type":"application/octet-stream","Content-Disposition":'attachment; filename="receipt-'+n+(row.mime==="image/png"?".png":".jpg")+'"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; sandbox"}});
  }
  const rows=await receiptQueue(env.DB);
  return pilotPage("<h2>سجل الإيصالات — للمراجعة فقط</h2>"+rows.map(r=>"<article><p>H-"+String(r.serial).padStart(9,"0")+" | "+esc(r.invoice_state)+" | "+esc(r.alert_state)+"</p><p>Order: "+esc(r.invoice_id)+"</p><p>TXID: "+esc(r.txid)+"</p><p>Amount: "+esc(sharedFormatAmount(r.amount))+" USDT | Claims: "+r.claims+"</p></article>").join("")+formHTML);
 }catch{return pilotPage("Review unavailable",503)}
}

// Private editorial tools, never a payment or public publication authorization.
async function humanityEditorialAdmin(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return new Response("Official domain required",{status:403});
 const formHTML='<form method="post" action="/editorial-admin">'+ownerField+'<label>مؤشر الصفحة التالية (اختياري)<input name="after" maxlength="36" dir="ltr"></label><button name="action" value="queue">عرض المشاركات المدفوعة</button><p></p><button name="action" value="export">تصدير صفحة من المشاركات المعتمدة</button></form>';
 if(request.method==="GET")return pilotPage('<h2>تحرير كتاب البشرية — خاص بالمالك</h2><p>المراجعة لا تؤكد دفعة ولا تنشر محتوى تلقائياً. التصدير للمشاركات المدفوعة والمعتمدة فقط.</p>'+formHTML);
 if(request.method!=="POST"||request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site")return pilotPage("طلب غير صالح",403);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24||token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return pilotPage("رمز غير صحيح",403);
 const action=String(form.get("action")||"queue"),after=String(form.get("after")||"").trim();
 if(after&&!uuidFormat.test(after))return pilotPage("مؤشر غير صالح",400);
 try{
  const db=env.DB;await initDirectLedger(db);await initShared(db);await initEditorial(db);
  if(action==="export"){
   const page=await editorialPage(db,{after,limit:100});
   // Export is private and paginated; this is not a final or immutable book.
   return new Response(JSON.stringify({kind:"private-editorial-draft",next:page.next,entries:page.entries}),{headers:{"Content-Type":"application/json; charset=utf-8","Content-Disposition":'attachment; filename="Humanity-editorial-draft.json"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex,nofollow","Content-Security-Policy":"default-src 'none'; sandbox"}});
  }
  let result="";
  if(action==="decide"){
   const invoiceId=String(form.get("invoice")||""),state=String(form.get("state")||""),reasonCode=String(form.get("reason")||"");
   if(!uuidFormat.test(invoiceId)||!["approved","rejected","needs-correction"].includes(state)||!["reviewed","rights","private-data","unsafe-content","other"].includes(reasonCode)||form.get("confirm")!=="yes"||(state==="approved")!==(reasonCode==="reviewed"))return pilotPage("قرار غير صالح",400);
   result=await decideEditorial(db,{invoiceId,state,reasonCode})?"تم تسجيل القرار.":"لم يتغير القرار؛ تحقق من حالة الدفع.";
  }else if(action!=="queue")return pilotPage("طلب غير صالح",400);
  const q=await db.prepare("SELECT d.id,d.name,d.country,d.message,d.lang,COALESCE(m.state,'pending') AS review_state FROM direct_verified_drafts_v16 d JOIN shared_invoices_v16 i ON i.id=d.id LEFT JOIN editorial_decisions_v16 m ON m.invoice_id=i.id WHERE i.state='paid' AND d.id>? ORDER BY d.id LIMIT 20").bind(after).all();
  const rows=q.results||[];
  const body=rows.map(r=>'<article><p><b>'+esc(r.name)+'</b> — '+esc(r.country)+'</p><p>'+esc(r.message)+'</p><p>حالة المراجعة: '+esc(r.review_state)+'</p><p>مرجع داخلي: <span dir="ltr">'+esc(r.id)+'</span></p></article>').join("");
  const review='<form method="post" action="/editorial-admin">'+ownerField+'<input type="hidden" name="action" value="decide"><label>المرجع الداخلي للمشاركة<input name="invoice" maxlength="36" dir="ltr" required></label><label>القرار<select name="state"><option value="needs-correction">بحاجة إلى تصحيح</option><option value="approved">معتمد تحريرياً</option><option value="rejected">مرفوض تحريرياً</option></select></label><label>السبب<select name="reason"><option value="other">آخر</option><option value="reviewed">تمت المراجعة</option><option value="rights">حقوق النشر</option><option value="private-data">بيانات خاصة</option><option value="unsafe-content">محتوى غير ملائم</option></select></label><label><input name="confirm" value="yes" type="checkbox" required> راجعت المشاركة وأؤكد القرار التحريري فقط.</label><button>حفظ القرار</button></form>';
  return pilotPage('<h2>مراجعة المشاركات المدفوعة</h2><p>'+esc(result)+'</p><p>المشاركات في هذه الصفحة: '+rows.length+'</p>'+body+(rows.length===20?'<p>مؤشر الصفحة التالية: <b dir="ltr">'+esc(rows[19].id)+'</b></p>':"")+review+formHTML+'<p>التصدير مسودة خاصة متغيرة. لا يمثل النسخة النهائية ولا إتاحة الكتاب للجمهور.</p>');
 }catch{return pilotPage("تعذر إكمال المراجعة.",503)}
}

// Owner-only snapshot rehearsal. Candidate creation requires an ended configured campaign.
async function humanityEditionAdmin(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return new Response("Official domain required",{status:403});
 const formHTML='<form method="post" action="/edition-admin">'+ownerField+'<label>معرّف النسخة (للتصدير أو الإلغاء أو الختم)<input name="edition" maxlength="36" dir="ltr"></label><label>مؤشر الصفحة<input name="after" type="number" min="0" value="0"></label><button name="action" value="list">عرض حالة النسخ</button><p></p><button name="action" value="page">تصدير صفحة خاصة</button><p></p><label><input name="confirm" value="yes" type="checkbox"> أؤكد إجراء إدارة النسخة فقط، وليس نشرها.</label><button name="action" value="create">إنشاء نسخة مرشحة بعد انتهاء الحملة</button><p></p><button name="action" value="seal">ختم النسخة المرشحة</button><p></p><button name="action" value="revoke">إلغاء النسخة</button></form>';
 if(request.method==="GET")return pilotPage('<h2>إدارة الإصدار المشترك — خاص بالمالك</h2><p>نسخة مرشحة خاصة بحد 1000 مشاركة. لا تنشر الكتاب ولا تفتح البيع أو المزاد.</p>'+formHTML);
 if(request.method!=="POST"||request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site")return pilotPage("طلب غير صالح",403);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24||token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return pilotPage("رمز غير صحيح",403);
 try{
  const db=env.DB;await initDirectLedger(db);await initShared(db);await initEditorial(db);await initEdition(db);
  const action=String(form.get("action")||"list"),id=String(form.get("edition")||"");
  let result="";
  if(action==="page"){
   if(!uuidFormat.test(id))return pilotPage("معرّف غير صالح",400);
   const p=await editionPage(db,{id,after:Number(form.get("after")||0)});
   return new Response(JSON.stringify({kind:"private-edition-page",edition:id,...p}),{headers:{"Content-Type":"application/json; charset=utf-8","Content-Disposition":'attachment; filename="Humanity-edition-page.json"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; sandbox"}});
  }
  if(["create","seal","revoke"].includes(action)){
   if(form.get("confirm")!=="yes")return pilotPage("تأكيد مطلوب",400);
   if(action==="create"){
    const start=Date.parse(env.HUMANITY_CAMPAIGN_START_UTC||""),campaignEnd=start+34*86400000;
    if(!Number.isSafeInteger(start)||campaignEnd>Date.now())return pilotPage("الحملة غير محددة أو لم تنته بعد.",409);
    const fresh=crypto.randomUUID();
    result=await createEditionCandidate(db,{id:fresh,campaignEnd})?"تم إنشاء نسخة مرشحة: "+fresh:"تعذر إنشاء النسخة: تحقق من اكتمال المراجعة والحد التشغيلي.";
   }else{
    if(!uuidFormat.test(id))return pilotPage("معرّف غير صالح",400);
    if(action==="seal"){
     const digest=await sealEdition(db,id);result=digest?"ختم المحتوى الخاص: "+digest:"لم تُختم النسخة. تحقق من اكتمال المراجعة وعدم تغير أهلية المشاركات.";
    }else result=await revokeEdition(db,id)?"تم إلغاء إتاحة النسخة الخاصة.":"لم تتغير الحالة.";
   }
  }else if(action!=="list")return pilotPage("طلب غير صالح",400);
  const q=await db.prepare("SELECT id,entry_count,state,sha256 FROM edition_manifest_v16 ORDER BY created_at DESC LIMIT 20").all();
  return pilotPage('<h2>حالة النسخ الخاصة</h2><p>'+esc(result)+'</p>'+(q.results||[]).map(r=>'<article><p dir="ltr">'+esc(r.id)+'</p><p>'+esc(r.state)+' | '+r.entry_count+'</p><p dir="ltr">'+esc(r.sha256||"")+'</p></article>').join("")+formHTML+'<p>الختم بصمة للمحتوى لا يمثل ملف الكتاب النهائي أو إثبات ملكية أو إعلان مزاد. الإتاحة للمشترين لم تُفعّل.</p>');
 }catch{return pilotPage("تعذر إدارة النسخة.",503)}
}

// Private personal-transfer diagnostic; not a purchase, no customer funds or sale.
async function humanityOwnerTransfer(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return new Response("Official domain required",{status:403});
 const buttons='<form method="post" action="/owner-transfer-test">'+ownerField+'<button name="action" value="status">عرض حالة الاختبار</button><p></p><label><input type="checkbox" name="own" value="yes"> أؤكد أنني أتحكم في المحفظتين وأن تحويل المال بينهما مشروع ومسموح لي، وأتحمل رسوم الشبكة.</label><button name="action" value="create">إنشاء اختبار تحويل شخصي واحد</button><p></p><label>رقم المعاملة TXID<input name="txid" dir="ltr" maxlength="64"></label><button name="action" value="confirm">التحقق من المعاملة المؤكدة</button><p></p><button name="action" value="mail">إرسال نموذج الوثائق بعد التحقق</button></form>';
 const view=(body,status=200)=>pilotPage('<h2>اختبار تحويل شخصي حقيقي للمالك فقط</h2><p>لا يُعد هذا شراءً أو إيراداً أو تفعيل بيع. لا ترسل أي مبلغ قبل ظهور بيانات الاختبار الموثقة، ولا تستخدم محفظة لا تملكها أو منصة تداول. لا تشارك مفتاحاً خاصاً أو كلمات استرداد.</p>'+body+buttons,status);
 if(request.method==="GET")return view("");
 if(request.method!=="POST"||request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site")return view("طلب غير صالح",403);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(!env.DB||!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24||token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return view("رمز غير صحيح أو إعداد غير مكتمل",403);
 try{
  const db=env.DB,now=Date.now(),action=String(form.get("action")||"status");await initOwnerTransfer(db);
  let row=await db.prepare("SELECT * FROM owner_transfer_v13 WHERE id=1").first(),msg="";
  if(action==="create"){
   if(form.get("own")!=="yes"||!env.TRON_GRID_API_KEY||!env.BROWSER||!env.RESEND_API_KEY||!env.MAIL_TEST_TO)return view("يلزم تأكيد الملكية والمشروعية واكتمال إعدادات الاختبار.",409);
   const w=await db.prepare("SELECT w.sender_hex,w.claimed_address FROM wallet_proof_demo_v2 w JOIN checkout_pilot p ON p.order_ref=w.order_ref WHERE p.id=? AND p.state='verified' AND w.state='verified'").bind(pilotId).first();
   if(!w||!/^[0-9a-f]{40}$/.test(w.sender_hex)||w.sender_hex===recipientHex||await base58TronAddress(w.sender_hex)!==w.claimed_address)return view("يلزم إثبات ملكية محفظة إرسال منفصلة أولاً. <a href='/wallet-proof-test'>اختبار المحفظة</a>",409);
   row=await createOwnerTransfer(db,w.sender_hex,now);
  }else if(action==="confirm"){
   const txid=String(form.get("txid")||"").trim().toLowerCase();
   if(!row||!hex64(txid))return view("لا يوجد اختبار أو رقم معاملة صالح.",400);
   if(row.state==="waiting"){
    const receipt=await fetchSolidReceipt(txid,env);
    msg=await confirmOwnerTransfer(db,row,receipt,txid,now)?"تم التحقق من التحويل الشخصي على الشبكة.":"لم تتطابق المعاملة المؤكدة مع الاختبار. لا ترسل مبلغاً آخر.";
   }else msg="سبق تسجيل نتيجة لهذا الاختبار. لا تكرر التحويل.";
  }else if(action==="mail"){
   const claim=await db.prepare("UPDATE owner_transfer_v13 SET state='rendering',updated_at=? WHERE id=1 AND state IN ('confirmed','render_error')").bind(now).run();
   if(Number(claim.meta?.changes)!==1)return view("لا يوجد تحويل مؤكد جاهز للإرسال، أو سبق الإرسال.",409);
   let pdf;
   try{pdf=await humanityBrowserPDF(env,"bundle","ar");}catch{await db.prepare("UPDATE owner_transfer_v13 SET state='render_error' WHERE id=1 AND state='rendering'").run();return view("تعذر إنشاء الملف. لا تعاود التحويل.",503);}
   const send=await db.prepare("UPDATE owner_transfer_v13 SET state='sending',updated_at=? WHERE id=1 AND state='rendering'").bind(Date.now()).run();
   if(Number(send.meta?.changes)!==1)return view("تعذر حجز الإرسال.",409);
   let state="unknown";
   try{const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"humanity-owner-transfer-v13"},redirect:"manual",signal:AbortSignal.timeout(20000),body:JSON.stringify({from:sender,to:[env.MAIL_TEST_TO],subject:"Humanity owner transfer diagnostic - verified network receipt",text:"Private owner transfer verified. Sample documents only. Not a purchase or revenue.",attachments:[{filename:"Humanity-TEST-owner-transfer.pdf",content:pdf.content}]})});let j=null;try{j=await res.json()}catch{}if(res.ok&&typeof j?.id==="string")state="accepted";else if(res.status>=400&&res.status<500&&res.status!==408&&res.status!==429)state="review";}catch{}
   await db.prepare("UPDATE owner_transfer_v13 SET state=?,updated_at=? WHERE id=1 AND state='sending'").bind(state,Date.now()).run();
   msg="نتيجة الإرسال: "+state+". راجع بريد المشروع. لا تكرر التحويل.";
  }else if(action!=="status")return view("طلب غير صالح",400);
  row=await db.prepare("SELECT * FROM owner_transfer_v13 WHERE id=1").first();
  if(!row)return view("لم يُنشأ اختبار.");
  const instructions=row.state==="waiting"&&row.expires_at>now?'<article><p>المبلغ الصافي المحدد للاختبار: 1 USDT عبر TRC20 فقط.</p><p>محفظة الإرسال الموثقة: <span dir="ltr">'+esc(await base58TronAddress(row.sender_hex))+'</span></p><p>محفظة الاستقبال: <span dir="ltr">'+esc(await base58TronAddress(recipientHex))+'</span></p><p>تحقق من العنوانين والمبلغ والرسوم داخل محفظتك قبل اتخاذ قرارك. بعد تحويل واحد فقط أدخل TXID. لا تستخدم منصة تداول أو تعاود التحويل.</p><p>تنتهي الصلاحية UTC: '+esc(new Date(row.expires_at).toISOString())+'</p></article>':"<p>لا تحول أي مبلغ لهذا الاختبار الآن.</p>";
  return view('<p>'+esc(msg)+'</p><p>الحالة: '+esc(row.state)+'</p>'+instructions+(row.txid?'<p dir="ltr">'+esc(row.txid)+'</p>':""));
 }catch{return view("تعذر إكمال التحقق. لا تحول مبلغاً آخر.",503)}
}

async function humanityOwnerKucoin(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return new Response("Official domain required",{status:403});
 const buttons='<form method="post" action="/owner-kucoin-test">'+ownerField+'<button name="action" value="status">عرض حالة الاختبار</button><p></p><label><input type="checkbox" name="own" value="yes"> أؤكد أن حساب KuCoin ومحفظة الاستقبال لي، والسحب الشخصي مسموح لي وأتحمل الرسوم.</label><button name="action" value="create">إنشاء اختبار KuCoin واحد</button><p></p><label>رقم المعاملة TXID<input name="txid" dir="ltr" maxlength="64"></label><label>مرجع السحب من KuCoin (أو TXID إذا كان المرجع الوحيد)<input name="withdrawal" dir="ltr" maxlength="128"></label><label><input type="checkbox" name="history" value="yes"> تحققت بنفسي من سجل السحب في حسابي وأن المعاملة تطابقه.</label><button name="action" value="confirm">التحقق من المعاملة المؤكدة</button><p></p><button name="action" value="mail">إرسال نموذج الوثائق بعد التحقق</button></form>';
 const view=(body,status=200)=>pilotPage('<h2>اختبار سحب KuCoin شخصي للمالك فقط</h2><p>لا يُعد هذا شراءً أو إيراداً أو تفعيل بيع. لا ترسل أي مبلغ قبل ظهور بيانات الاختبار الموثقة، واستخدم حسابك الشخصي في KuCoin فقط. مطابقة الشبكة لا تثبت ملكية حساب المنصة. لا تشارك مفتاحاً خاصاً أو كلمات استرداد.</p>'+body+buttons,status);
 if(request.method==="GET")return view("");
 if(request.method!=="POST"||request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site")return view("طلب غير صالح",403);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(!env.DB||!env.MAIL_TEST_TOKEN||env.MAIL_TEST_TOKEN.length<24||token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return view("رمز غير صحيح أو إعداد غير مكتمل",403);
 try{
  const db=env.DB,now=Date.now(),action=String(form.get("action")||"status");await initOwnerKucoin(db);
  let row=await db.prepare("SELECT * FROM owner_kucoin_v14 WHERE id=1").first(),msg="";
  if(action==="create"){
   if(form.get("own")!=="yes"||!env.TRON_GRID_API_KEY||!env.BROWSER||!env.RESEND_API_KEY||!env.MAIL_TEST_TO)return view("يلزم تأكيد الملكية والمشروعية واكتمال إعدادات الاختبار.",409);
   row=await createOwnerKucoin(db,now);
  }else if(action==="confirm"){
   const txid=String(form.get("txid")||"").trim().toLowerCase();
   if(!row||!hex64(txid)||form.get("history")!=="yes")return view("لا يوجد اختبار أو رقم معاملة صالح.",400);
   if(row.state==="waiting"){
    const receipt=await fetchSolidReceipt(txid,env);
    msg=await confirmOwnerKucoin(db,row,receipt,txid,String(form.get("withdrawal")||"").trim(),now)?"تمت مطابقة التحويل الوارد على الشبكة مع مبلغ الاختبار. ملكية حساب KuCoin ليست مثبتة آلياً.":"لم تتطابق المعاملة المؤكدة مع الاختبار. لا ترسل مبلغاً آخر.";
   }else msg="سبق تسجيل نتيجة لهذا الاختبار. لا تكرر التحويل.";
  }else if(action==="mail"){
   const claim=await db.prepare("UPDATE owner_kucoin_v14 SET state='rendering',updated_at=? WHERE id=1 AND state IN ('confirmed','render_error')").bind(now).run();
   if(Number(claim.meta?.changes)!==1)return view("لا يوجد تحويل مؤكد جاهز للإرسال، أو سبق الإرسال.",409);
   let pdf;
   try{pdf=await humanityBrowserPDF(env,"bundle","ar");}catch{await db.prepare("UPDATE owner_kucoin_v14 SET state='render_error' WHERE id=1 AND state='rendering'").run();return view("تعذر إنشاء الملف. لا تعاود التحويل.",503);}
   const send=await db.prepare("UPDATE owner_kucoin_v14 SET state='sending',updated_at=? WHERE id=1 AND state='rendering'").bind(Date.now()).run();
   if(Number(send.meta?.changes)!==1)return view("تعذر حجز الإرسال.",409);
   let state="unknown";
   try{const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"humanity-owner-kucoin-v14"},redirect:"manual",signal:AbortSignal.timeout(20000),body:JSON.stringify({from:sender,to:[env.MAIL_TEST_TO],subject:"Humanity owner KuCoin diagnostic - verified network receipt",text:"Private owner withdrawal diagnostic: matching incoming transfer observed. KuCoin account ownership not independently verified. Sample documents only. Not a purchase or revenue.",attachments:[{filename:"Humanity-TEST-owner-kucoin.pdf",content:pdf.content}]})});let j=null;try{j=await res.json()}catch{}if(res.ok&&typeof j?.id==="string")state="accepted";else if(res.status>=400&&res.status<500&&res.status!==408&&res.status!==429)state="review";}catch{}
   await db.prepare("UPDATE owner_kucoin_v14 SET state=?,updated_at=? WHERE id=1 AND state='sending'").bind(state,Date.now()).run();
   msg="نتيجة الإرسال: "+state+". راجع بريد المشروع. لا تكرر التحويل.";
  }else if(action!=="status")return view("طلب غير صالح",400);
  row=await db.prepare("SELECT * FROM owner_kucoin_v14 WHERE id=1").first();
  if(!row)return view("لم يُنشأ اختبار.");
  const instructions=row.state==="waiting"&&row.expires_at>now?'<article><p>المبلغ الصافي المحدد للاختبار: 2.01 USDT عبر TRC20 فقط. السحب 4 USDT إذا بقيت الرسوم 1.99. إذا تغيرت الرسوم أو الصافي لا تنفذ السحب.</p><p>محفظة الاستقبال: <span dir="ltr">'+esc(await base58TronAddress(recipientHex))+'</span></p><p>تحقق من العنوانين والمبلغ والرسوم داخل محفظتك قبل اتخاذ قرارك. بعد سحب واحد فقط، تحقق من سجل KuCoin وأدخل TXID ومرجع السحب. لا تعاود التحويل.</p><p>تنتهي الصلاحية UTC: '+esc(new Date(row.expires_at).toISOString())+'</p></article>':"<p>لا تحول أي مبلغ لهذا الاختبار الآن.</p>";
  return view('<p>'+esc(msg)+'</p><p>الحالة: '+esc(row.state)+'</p>'+instructions+(row.txid?'<p dir="ltr">'+esc(row.txid)+'</p>':""));
 }catch{return view("تعذر إكمال التحقق. لا تحول مبلغاً آخر.",503)}
}

async function handleHumanityLaunchAdmin(request,env){
 const url=new URL(request.url);
 if(url.hostname!==officialHost)return new Response("Official domain required",{status:403});
 const formHTML='<form method="post" action="/launch-admin">'+ownerField+'<button>عرض فحص جاهزية الإطلاق</button></form>';
 if(request.method==="GET")return pilotPage('<h2>مراجعة جاهزية الإطلاق</h2><p>قراءة الإعدادات فقط، لا ينشئ فاتورة ولا يفتح المبيعات.</p>'+formHTML);
 if(request.method!=="POST"||request.headers.get("Origin")!==url.origin)return pilotPage("طلب غير صالح",403);
 const form=await smallForm(request),token=form?.get("token")||"";
 if(!env.MAIL_TEST_TOKEN||token.length>200||!await tokenMatches(token,env.MAIL_TEST_TOKEN))return pilotPage("رمز غير صحيح",403);
 const checks=[
 ["قاعدة البيانات",!!env.DB],["البريد — وجود المفتاح فقط",!!env.RESEND_API_KEY],["الحماية — وجود المفتاح فقط",!!env.TURNSTILE_SECRET_KEY],["محرك الوثائق — وجود الربط فقط",!!env.BROWSER],
 ["بوابة NOWPayments السابقة متوقفة",!humanityCheckoutApproved(env)],
 ["شروط البيع والنشر باللغتين وإعداد التسجيل",humanityLegacyRegistrationConfigured(env)],
 ["اعتماد قانونية التحصيل والسحب — إعداد يدوي وليس إثباتاً مستقلاً",env.HUMANITY_MERCHANT_APPROVAL==="verified-merchant-and-withdrawal"],
 ["موعد الحملة معرّف",humanityCampaignPrice(env.HUMANITY_CAMPAIGN_START_UTC).state!=="unscheduled"],
 ["تفعيل التسجيل المباشر",humanityDirectRegistrationApproved(env)],
 ["تفعيل التحصيل بالمحفظة المشتركة",humanitySharedCheckoutApproved(env)],
 ["تفعيل تسليم الوثائق بالمحفظة المشتركة",humanitySharedFulfillmentApproved(env)],
 ["التسوية الدورية للمدفوعات — مبرمجة لكن لم تعتمد بعد",humanitySharedReconcileApproved(env)],
 ["إثبات دفعات منصات التداول — لا يزال للمراجعة",false],
 ["اختبار دورة شراء حقيقية واعتماد الإصدار المشترك — لم يكتملا",false]
 ];
 let schema=false,shared=false,editorial=false,scan=false,wallet=false,tron=false,receiptSchema=false,recoverySchema=false;
 let enRehearsal=null;try{enRehearsal=await env.DB.prepare("SELECT state,diagnostic FROM launch_owner_rehearsal_v4 WHERE id IN (?,?) ORDER BY CASE WHEN state='accepted' THEN 0 WHEN id='launch-owner-en-v9' THEN 1 ELSE 2 END LIMIT 1").bind("launch-owner-en-v4","launch-owner-en-v9").first()}catch{}
 checks.push(["اختبار إرسال PDF الإنجليزي للمالك — "+(enRehearsal?enRehearsal.state+" / "+enRehearsal.diagnostic:"لم يسجل بعد"),enRehearsal?.state==="accepted"]);
 try{await humanityDirectRegistrationSchema(env.DB);schema=true}catch{}
 try{await initShared(env.DB);shared=true;await initEditorial(env.DB);editorial=true;await initScan(env.DB);scan=true}catch{}
 try{wallet=await base58TronAddress(recipientHex)==="TXbk4xLduGjzcDdqg5iyVkzxrxbbA7hMV1"}catch{}
 try{await initReceiptIntake(env.DB);receiptSchema=true}catch{}
 try{await initRecovery(env.DB);recoverySchema=true}catch{}
 let editionSchema=false;try{await initEdition(env.DB);await initEditionAccess(env.DB);editionSchema=true}catch{}
 checks.push(["جداول النسخة المشتركة وإذن القراءة — إنشاء فقط",editionSchema]);
 checks.push(["جداول رفع الإيصالات الخاصة — إنشاء فقط",receiptSchema],["جداول استرجاع الوثائق — إنشاء فقط",recoverySchema]);
 tron=!!env.TRON_GRID_API_KEY;
 checks.push(["إنشاء جداول التسجيل والفواتير والتسليم الجديدة",schema],["جداول الفواتير المشتركة والمراجعة والتسليم — تسعير 10–43",shared],["جداول تحرير الكتاب والتصدير",editorial],["جدول مؤشرات التسوية الدورية",scan],["مطابقة عنوان الاستقبال العام — لا يثبت السيطرة على الأموال",wallet],["مفتاح مزود قراءة شبكة TRON — وجوده فقط",tron]);
 return pilotPage('<h2>جاهزية الإطلاق — فحص الإعدادات</h2><ul>'+checks.map(([label,ok])=>'<li>'+(ok?'✓ ':'✗ ')+esc(label)+'</li>').join("")+'</ul><p>هذا فحص إعدادات، وليس اختبار دفع حقيقي أو تحققاً قانونياً. لا تغيّر مفاتيح التفعيل قبل اعتماد الشروط واختبار دورة الدفع والسحب والتسليم.</p>'+formHTML);
}

function humanityCampaignInfo(request,env){
 if(new URL(request.url).hostname!==officialHost)return humanityRegistrationJSON({error:"official-domain-required"},403);
 if(!["GET","HEAD"].includes(request.method))return humanityRegistrationJSON({error:"method-not-allowed"},405);
 const info=bookReleaseState(env).pricing;
 const response=humanityRegistrationJSON({...info,serverUTC:new Date().toISOString()});
 return request.method==="HEAD"?new Response(null,{headers:response.headers,status:response.status}):response;
}

// Initial service layer. Sales and data collection stay disabled.
export default {
  async scheduled(controller,env,ctx){
    ctx.waitUntil((async()=>{try{await humanityEnglishLaunchRehearsal(env)}catch{};try{await humanityReceiptAlertNext(env)}catch{};try{await humanityReconcileOne(env)}catch{};try{if(humanityFulfillmentApproved(env))await humanityFulfillNext(env)}catch{};try{if(humanityDirectFulfillmentApproved(env))await humanityDirectFulfillNext(env)}catch{};try{if(humanitySharedReconcileApproved(env))await humanitySharedReconcileNext(env)}catch{};try{if(humanitySharedFulfillmentApproved(env))await humanitySharedFulfillNext(env)}catch{}})());
  },
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (["/api/mail-test","/api/registration-test","/api/official-mail-test"].includes(path)) return new Response("Completed test retired",{status:410});
    if (path === "/join-test") return new Response("Completed registration pilot retired",{status:410});
    if (path === "/checkout-test") return joinPilot(request,env);
    if (path === "/security-test") return handleSecurityTest(request,env);
    if (path === "/payment-test") return handlePaymentTest(request,env);
    if (path === "/tron-live-test") return handleTronLiveTest(request,env);
    if (path === "/delivery-test") return handleDeliveryTest(request,env);
    if (path === "/pdf-test") return handlePDFTest(request,env);
    if (path === "/wallet-proof-test") return handleWalletProofTest(request,env);
    if (path === "/owner-flow") return handleOwnerFlow(request,env);
    if (path === "/receipt-binding-test") return handleReceiptBindingTest(request,env);
    if (path === "/commerce-test") return handleCommerceDemo(request,env);
    if (path === "/register-pilot") return handleRegistrationPilot(request,env);
    if (path === "/draft-wallet-pilot") return handleDraftWallet(request,env);
    if (path === "/universal-pay-test") return handleUniversalPay(request,env);
    if (path === "/dedicated-pay-test") return handleDedicatedDemo(request,env);
    if (path === "/address-source-test") return handleAddressDemo(request,env);
    if (path === "/sweep-cost") return handleFeeAssessment(request,env);
    if (path === "/document-preview") return handleHumanityPrintPreview(request);
    if (path === "/document-pdf-test") return handleHumanityPDFRenderTest(request,env);
    if (path === "/gateway-check") return handleGatewayCheck(request,env);
    if (path === "/gateway-ipn-test") return handleNPIPNTest(request,env);
    if (path === "/gateway-readiness") return handleNPReadiness(request,env);
    if (path === "/gateway-order-pilot") return handleNPOwnerOrder(request,env);
    if (path === npIPNPath) return handleNPIPN(request,env);
    if (path === "/api/campaign") return humanityCampaignInfo(request,env);
    if (path === "/launch-admin") return handleHumanityLaunchAdmin(request,env);
    if(path==="/owner-transfer-test")return humanityOwnerTransfer(request,env);
    if(path==="/owner-kucoin-test")return humanityOwnerKucoin(request,env);
    if(path==="/edition-admin")return humanityEditionAdmin(request,env);
    if(path==="/shared-edition")return humanityBuyerEdition(request,env);
    if(path==="/editorial-admin")return humanityEditorialAdmin(request,env);
    if(path==="/receipt-intake")return humanityReceiptIntake(request,env);
    if(path==="/receipt-review-admin")return humanityReceiptReviewAdmin(request,env);
    if(path==="/documents")return humanityDocumentRecovery(request,env);
    if(path==="/documents/start"||path==="/documents/verify")return humanityDocumentRecovery(request,env,path.split("/").pop());
    if (path === "/exchange-review-admin") return humanityExchangeReviewAdmin(request,env);
    if (path === "/fulfillment-admin") return handleHumanityFulfillmentAdmin(request,env);
    if (path === "/shared-checkout") return humanitySharedCheckoutWeb(request,env);
    if (["create","challenge","prove","confirm","exchange","status"].some(action=>path==="/shared-checkout/"+action)) return humanitySharedCheckoutWeb(request,env,path.split("/").pop());
    if (path === "/checkout") return humanityCheckoutWeb(request,env);
    if (path === "/checkout/create") return humanityCheckoutWeb(request,env,"create");
    if (path === "/register"||path==="/buy") return humanityRegistrationWeb(request,env);
    if (path === "/register/start") return humanityRegistrationWeb(request,env,"start");
    if (path === "/register/verify") return humanityRegistrationWeb(request,env,"verify");
    if (["create","challenge","prove","confirm","exchange","status"].some(action=>path==="/api/shared-checkout/"+action)) return handleHumanitySharedCheckout(request,env,path.split("/").pop());
    if (path === "/api/direct-checkout/create") return handleHumanityDirectCheckout(request,env,"create");
    if (path === "/api/direct-checkout/confirm") return handleHumanityDirectCheckout(request,env,"confirm");
    if (path === "/api/direct-checkout/status") return handleHumanityDirectCheckout(request,env,"status");
    if (path === "/api/commercial-checkout/create") return handleHumanityCommercialCheckout(request,env,"create");
    if (path === "/api/commercial-checkout/status") return handleHumanityCommercialCheckout(request,env,"status");
    if (path === "/api/commercial-registration/start") return humanityDirectRegistrationApproved(env)?handleHumanityDirectRegistration(request,env,"start"):handleHumanityCommercialRegistration(request,env,"start");
    if (path === "/api/commercial-registration/verify") return humanityDirectRegistrationApproved(env)?handleHumanityDirectRegistration(request,env,"verify"):handleHumanityCommercialRegistration(request,env,"verify");
    if (path === "/wallet-pilot.js" && request.method==="GET" && new URL(request.url).hostname===officialHost) return new Response(walletPilotJS,{headers:{"Content-Type":"application/javascript; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
    if (path === "/api/status" && ["GET", "HEAD"].includes(request.method)) {
      let databaseReady = false;
      try {
        const result = await env.DB.prepare("SELECT COUNT(*) AS total FROM sqlite_schema WHERE type = 'table' AND name IN ('orders', 'payments', 'pages', 'mail_outbox')").first();
        databaseReady = Number(result?.total) === 4;
      } catch { /* Keep internal errors and credentials private. */ }
      return new Response(request.method === "HEAD" ? null : JSON.stringify({
        service: "book-of-humanity", version: "0.55", mode: humanitySharedCheckoutApproved(env)?"commercial":"preview", checkoutEnabled: humanitySharedCheckoutApproved(env), paymentGateway: "retired", directPaymentEnabled: false, pricing: bookReleaseState(env).pricing, databaseReady
      }), {headers: {"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
    }
    if (path.startsWith("/api/")) {
      return new Response(JSON.stringify({error:"Not available during preview"}), {status:503,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
    }
    if(path==="/"&&["GET","HEAD"].includes(request.method)&&humanitySharedCheckoutApproved(env)){
      const response=await env.ASSETS.fetch(request);
      if(request.method==="HEAD"||!response.ok)return response;
      // Keep the free editor; the separate paid flow shows the actual price and approved terms.
      const body=(await response.text()).replace("<main>","<main><p class=notice><a class=cta href='/buy?lang=en'>Create a paid page</a> <a class=cta href='/buy?lang=ar'>شراء صفحة شخصية</a></p>");
      const headers=new Headers(response.headers);headers.delete("Content-Length");headers.delete("ETag");headers.set("Cache-Control","no-store");
      return new Response(body,{status:response.status,headers});
    }
    const response = await env.ASSETS.fetch(request);
    const headers = new Headers(response.headers);
    headers.set("X-Content-Type-Options","nosniff");
    headers.set("Referrer-Policy","strict-origin-when-cross-origin");
    headers.set("X-Frame-Options","DENY");
    headers.set("Permissions-Policy","camera=(), microphone=(), geolocation=()");
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  }
};
