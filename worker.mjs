// Owner-only, fixed-recipient mail smoke test. Remove after verification.
function mailTestReply(message, status = 200, form = false) {
  const content = form
    ? '<form method="post" action="/api/mail-test"><label>رمز الاختبار الخاص <input type="password" name="token" minlength="24" maxlength="200" required autocomplete="off"></label><p><button type="submit">إرسال رسالة الاختبار</button></p></form>'
    : '<p>' + message + '</p>';
  return new Response('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>اختبار البريد</title><body><h2>اختبار البريد — كتاب البشرية</h2>' + content + '</body></html>', {
    status, headers: {"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"same-origin","Content-Security-Policy":"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}
  });
}
async function tokenMatches(input, expected) {
  const encoder = new TextEncoder();
  const [a,b] = await Promise.all([input,expected].map(v=>crypto.subtle.digest("SHA-256",encoder.encode(v))));
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let difference = 0;
  for (let i=0;i<x.length;i++) difference |= x[i]^y[i];
  return difference === 0;
}
async function handleMailTest(request, env) {
  if (request.method === "GET") return mailTestReply("",200,true);
  if (request.method !== "POST") return mailTestReply("Method not allowed",405);
  const origin = request.headers.get("Origin");
  const site = request.headers.get("Sec-Fetch-Site");
  // Some in-app browsers omit or redact Origin for same-origin form posts.
  // Only accept that fallback with a same-origin fetch metadata signal.
  if (site === "cross-site" || (origin !== new URL(request.url).origin && !((origin === null || origin === "null") && site === "same-origin"))) return mailTestReply("طلب غير مسموح. افتح صفحة الاختبار مباشرة في Chrome ثم أعد المحاولة.",403);
  if (!request.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded")) return mailTestReply("طلب غير صالح",400);
  if (!env.MAIL_TEST_TOKEN || env.MAIL_TEST_TOKEN.length < 24 || !env.MAIL_TEST_TO || !env.RESEND_API_KEY) return mailTestReply("إعدادات الاختبار غير مكتملة",503);
  if (Number(request.headers.get("Content-Length") || 0) > 1024) return mailTestReply("طلب غير صالح",413);
  const reader = request.body?.getReader();
  if (!reader) return mailTestReply("طلب غير صالح",400);
  let size=0, chunks=[];
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1024){await reader.cancel();return mailTestReply("طلب غير صالح",413)}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
  const token=new URLSearchParams(new TextDecoder().decode(bytes)).get("token") || "";
  if(token.length > 200 || !await tokenMatches(token,env.MAIL_TEST_TOKEN)) return mailTestReply("رمز الاختبار غير صحيح",403);
  try {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS service_checks (id TEXT PRIMARY KEY, state TEXT NOT NULL)").run();
    const claim=await env.DB.prepare("INSERT OR IGNORE INTO service_checks (id,state) VALUES ('mail-smoke-v1','attempted')").run();
    if (Number(claim.meta?.changes)!==1) return mailTestReply("تم طلب الاختبار سابقاً؛ راجع لوحة Resend وسجل البريد.");
    const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"humanity-owner-mail-smoke-v1"},body:JSON.stringify({from:"Book of Humanity <onboarding@resend.dev>",to:[env.MAIL_TEST_TO],subject:"The Book of Humanity - Email test",text:"This is a test message from the Book of Humanity server. No order or payment has been created."})});
    await env.DB.prepare("UPDATE service_checks SET state=? WHERE id='mail-smoke-v1'").bind(response.ok?"accepted":"provider_error").run();
    return response.ok?mailTestReply("قبلت Resend طلب الإرسال. افحص بريدك."):mailTestReply("رفضت Resend طلب الإرسال. راجع سجل Resend.",502);
  } catch { return mailTestReply("تعذر تنفيذ الاختبار. راجع الإعدادات وسجل Resend قبل إعادة المحاولة.",503); }
}


// Isolated owner-only registration rehearsal. No real orders, pages or payments.
const rehearsalId = "registration-rehearsal-v1";
function rehearsalPage(message="", status=200, showForm=true) {
  const form = showForm ? '<form action="/api/registration-test" method="post"><label>رمز الاختبار الخاص <input type="password" name="token" minlength="24" maxlength="200" required autocomplete="off"></label><p><button type="submit" name="action" value="start">إرسال رمز التحقق إلى بريد المشروع</button></p><label>رمز التحقق الوارد بالبريد <input name="code" maxlength="32" autocomplete="one-time-code" spellcheck="false"></label><p><button type="submit" name="action" value="verify">تأكيد التسجيل التجريبي</button></p></form>' : '';
  return new Response('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>اختبار التسجيل</title><body><h2>كتاب البشرية — اختبار التسجيل الخاص</h2><p>اختبار معزول. لا ينشئ طلب شراء أو صفحة حقيقية ولا يستقبل أموالاً.</p><p>'+message+'</p>'+form+'</body></html>', {status,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Referrer-Policy":"same-origin","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Content-Security-Policy":"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
}
async function readSmallForm(request) {
  if(!request.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded")) return null;
  const reader=request.body?.getReader(); if(!reader) return null;
  let size=0, chunks=[];
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();return null}chunks.push(value)}
  const bytes=new Uint8Array(size);let off=0;for(const c of chunks){bytes.set(c,off);off+=c.length}
  return new URLSearchParams(new TextDecoder().decode(bytes));
}
async function codeDigest(value) {
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join("");
}
async function handleRegistrationTest(request, env) {
  if(request.method==="GET") return rehearsalPage();
  if(request.method!=="POST") return rehearsalPage("طريقة الطلب غير مسموحة.",405,false);
  const origin=request.headers.get("Origin"),site=request.headers.get("Sec-Fetch-Site");
  if(site==="cross-site" || (origin!==new URL(request.url).origin && !((origin===null||origin==="null")&&site==="same-origin"))) return rehearsalPage("افتح الرابط مباشرة في Chrome.",403,false);
  if(!env.DB || !env.RESEND_API_KEY || !env.MAIL_TEST_TO || !env.MAIL_TEST_TOKEN || env.MAIL_TEST_TOKEN.length<24) return rehearsalPage("إعدادات الاختبار غير مكتملة.",503,false);
  const form=await readSmallForm(request);
  const token=form?.get("token")||"";
  if(token.length>200 || !await tokenMatches(token,env.MAIL_TEST_TOKEN)) return rehearsalPage("رمز الاختبار الخاص غير صحيح.",403);
  const action=form?.get("action"), now=Math.floor(Date.now()/1000);
  try {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS registration_rehearsal (id TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL CHECK(state IN ('sending','sent','verified','failed')), created_at INTEGER NOT NULL, verified_at INTEGER)").run();
    if(action==="start"){
      const code=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,"0")).join("");
      const digest=await codeDigest(code);
      const claim=await env.DB.prepare("INSERT INTO registration_rehearsal (id,code_hash,expires_at,state,created_at) VALUES (?,?,?,'sending',?) ON CONFLICT(id) DO UPDATE SET code_hash=excluded.code_hash,expires_at=excluded.expires_at,attempts=0,state='sending',created_at=excluded.created_at,verified_at=NULL WHERE registration_rehearsal.expires_at < ? AND registration_rehearsal.state != 'verified'").bind(rehearsalId,digest,now+900,now,now).run();
      if(Number(claim.meta?.changes)!==1) return rehearsalPage("يوجد اختبار سابق: افحص بريدك وأدخل رمز التحقق. إذا كان الاختبار مكتملًا فلا حاجة لتكراره.");
      let response;
      try{response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"humanity-registration-"+digest},body:JSON.stringify({from:"Book of Humanity <onboarding@resend.dev>",to:[env.MAIL_TEST_TO],subject:"The Book of Humanity - Registration test",text:"Your private registration rehearsal code is: "+code+"\nExpires in 15 minutes. This is a test, not a purchase. Do not share the code."})})}catch{await env.DB.prepare("UPDATE registration_rehearsal SET state='failed' WHERE id=? AND code_hash=?").bind(rehearsalId,digest).run();return rehearsalPage("تعذر الاتصال بخدمة البريد. راجع سجل Resend قبل إعادة المحاولة.",502)}
      await env.DB.prepare("UPDATE registration_rehearsal SET state=? WHERE id=? AND code_hash=?").bind(response.ok?"sent":"failed",rehearsalId,digest).run();
      return response.ok?rehearsalPage("قبلت خدمة البريد طلب الإرسال. انسخ رمز التحقق من بريدك وأدخله أدناه."):rehearsalPage("رفضت خدمة البريد الطلب. راجع Resend. يمكن إعادة المحاولة بعد انتهاء صلاحية الاختبار.",502);
    }
    if(action==="verify"){
      const code=(form.get("code")||"").trim().toLowerCase();
      if(!/^[a-f0-9]{32}$/.test(code)) return rehearsalPage("أدخل رمز التحقق كاملاً كما ورد في البريد.",400);
      const digest=await codeDigest(code);
      const success=await env.DB.prepare("UPDATE registration_rehearsal SET state='verified',verified_at=?,code_hash='' WHERE id=? AND state='sent' AND expires_at>=? AND attempts<5 AND code_hash=?").bind(now,rehearsalId,now,digest).run();
      if(Number(success.meta?.changes)===1) return rehearsalPage("نجح التحقق من البريد وحُفظ التسجيل التجريبي في قاعدة البيانات. لم يتم إنشاء أي طلب شراء أو تحصيل أموال.",200,false);
      await env.DB.prepare("UPDATE registration_rehearsal SET attempts=attempts+1 WHERE id=? AND state='sent' AND expires_at>=? AND attempts<5 AND code_hash<>?").bind(rehearsalId,now,digest).run();
      return rehearsalPage("الرمز غير صحيح أو منتهي الصلاحية أو سبق استخدامه.",400);
    }
    return rehearsalPage("اختر إجراء الاختبار.",400);
  } catch {return rehearsalPage("تعذر تنفيذ اختبار التسجيل. راجع إعدادات الخادم.",503);}
}

// Initial service layer. Sales and data collection stay disabled.
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/api/mail-test") return mailTestReply("اكتمل اختبار البريد السابق.",410);
    if (path === "/api/registration-test") return handleRegistrationTest(request, env);
    if (path === "/api/status" && ["GET", "HEAD"].includes(request.method)) {
      let databaseReady = false;
      try {
        const result = await env.DB.prepare("SELECT COUNT(*) AS total FROM sqlite_schema WHERE type = 'table' AND name IN ('orders', 'payments', 'pages', 'mail_outbox')").first();
        databaseReady = Number(result?.total) === 4;
      } catch { /* Keep internal errors and credentials private. */ }
      return new Response(request.method === "HEAD" ? null : JSON.stringify({
        service: "book-of-humanity", version: "0.7", mode: "preview", checkoutEnabled: false, databaseReady
      }), {headers: {"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
    }
    if (path.startsWith("/api/")) {
      return new Response(JSON.stringify({error:"Not available during preview"}), {status:503,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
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
