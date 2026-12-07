// Owner-only, fixed-recipient mail smoke test. Remove after verification.
function mailTestReply(message, status = 200, form = false) {
  const content = form
    ? '<form method="post" action="/api/official-mail-test"><label>رمز الاختبار الخاص <input type="password" name="token" minlength="24" maxlength="200" required autocomplete="off"></label><p><button type="submit">إرسال رسالة الاختبار</button></p></form>'
    : '<p>' + message + '</p>';
  return new Response('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>اختبار البريد</title><body><h2>اختبار البريد الرسمي — كتاب البشرية</h2>' + content + '</body></html>', {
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
    const claim=await env.DB.prepare("INSERT OR IGNORE INTO service_checks (id,state) VALUES ('official-mail-smoke-v1','attempted')").run();
    if (Number(claim.meta?.changes)!==1) return mailTestReply("تم طلب الاختبار سابقاً؛ راجع لوحة Resend وسجل البريد.");
    const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"humanity-owner-official-mail-smoke-v1"},body:JSON.stringify({from:"The Book of Humanity <support@onehumanitybook.com>",to:[env.MAIL_TEST_TO],subject:"The Book of Humanity - Official domain email test",text:"This message tests sending from our verified official domain, onehumanitybook.com. No order or payment has been created."})});
    await env.DB.prepare("UPDATE service_checks SET state=? WHERE id='official-mail-smoke-v1'").bind(response.ok?"accepted":"provider_error").run();
    return response.ok?mailTestReply("قبلت Resend طلب الإرسال. افحص بريدك."):mailTestReply("رفضت Resend طلب الإرسال. راجع سجل Resend.",502);
  } catch { return mailTestReply("تعذر تنفيذ الاختبار. راجع الإعدادات وسجل Resend قبل إعادة المحاولة.",503); }
}


// Initial service layer. Sales and data collection stay disabled.
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/api/mail-test") return mailTestReply("اكتمل اختبار البريد السابق.",410);
    if (path === "/api/registration-test") return mailTestReply("اكتمل اختبار التسجيل السابق.",410);
    if (path === "/api/official-mail-test") {
      if (new URL(request.url).hostname !== "onehumanitybook.com") return new Response("Use the official domain", {status:403});
      return handleMailTest(request, env);
    }
    if (path === "/api/status" && ["GET", "HEAD"].includes(request.method)) {
      let databaseReady = false;
      try {
        const result = await env.DB.prepare("SELECT COUNT(*) AS total FROM sqlite_schema WHERE type = 'table' AND name IN ('orders', 'payments', 'pages', 'mail_outbox')").first();
        databaseReady = Number(result?.total) === 4;
      } catch { /* Keep internal errors and credentials private. */ }
      return new Response(request.method === "HEAD" ? null : JSON.stringify({
        service: "book-of-humanity", version: "0.8", mode: "preview", checkoutEnabled: false, databaseReady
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
