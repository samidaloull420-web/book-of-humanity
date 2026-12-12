import {decodeBase58,getBytes,sha256,toBeHex} from "ethers";
const SOLIDARITY_WALLET = "TXbk4xLduGjzcDdqg5iyVkzxrxbbA7hMV1";
function readBookReceiver(env){
 const address=env.HUMANITY_BOOK_TRON_ADDRESS;
 if(typeof address!=="string"||!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)||address===SOLIDARITY_WALLET)return null;
 try{
  const bytes=getBytes(toBeHex(decodeBase58(address),25));
  const checksum=Array.from(bytes.slice(21),b=>b.toString(16).padStart(2,"0")).join("");
  if(bytes[0]!==0x41||checksum!==sha256(sha256(bytes.slice(0,21))).slice(2,10))return null;
  return {address};
 }catch{return null;}
}

const SUPPORT = "support@onehumanitybook.com";
const PRICE = "10 USDT";
const NETWORK = "TRON (TRC20)";
const headers = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

export function bookManualTransfer(request, env) {
  if (!["GET", "HEAD"].includes(request.method)) return new Response(null, {
    status: 405, headers: { ...headers, Allow: "GET, HEAD" }
  });
  const ar = new URL(request.url).searchParams.get("lang") === "ar";
  const t = (en, arabic) => ar ? arabic : en;
  const title = t("A page in the Book of Humanity", "صفحة في كتاب البشرية");
  const wallet = env.HUMANITY_MANUAL_TRANSFER === "enabled" && env.HUMANITY_MANUAL_SUPPORT === "verified"
    ? readBookReceiver(env) : null;
  const subject = encodeURIComponent(t("Book of Humanity — transaction confirmation", "كتاب البشرية: تأكيد التحويل"));
  const body = encodeURIComponent(t("Transaction ID (TXID):\nOrder reference, if provided:\n", "معرّف التحويل (TXID):\nمرجع الطلب إن وُجد:\n"));
  const support = `<a dir="ltr" href="mailto:${SUPPORT}?subject=${subject}&amp;body=${body}">${SUPPORT}</a>`;
  const instructions = wallet ? `
    <p><strong>${PRICE}</strong> · ${t("One personalized digital page","صفحة رقمية شخصية واحدة")}</p>
    <p>${t("Transfers are made outside this site. Use only USDT on the network shown below. Your wallet or exchange may charge separate fees. Transfers made to the wrong network or address may be unrecoverable.","التحويل خارج الموقع. استخدم USDT على الشبكة المذكورة فقط. قد تفرض المحفظة أو المنصة رسومًا منفصلة. قد يتعذّر استرجاع التحويل إذا استُخدمت شبكة أو محفظة خاطئة.")}</p>
    <p><strong dir="ltr">${NETWORK}</strong></p>
    <label for="wallet">${t("Book of Humanity receiving address","عنوان الاستلام الخاص بكتاب البشرية")}</label>
    <input id="wallet" dir="ltr" readonly value="${wallet.address}">
    <button id="copy" type="button">${t("Copy address","نسخ العنوان")}</button>
    <p id="copy-state" role="status"></p>
    <p>${t("After transferring, email the transaction ID to","بعد التحويل، أرسل معرّف المعاملة بالبريد إلى")} ${support}. ${t("We check transfers manually before confirming a page. A transaction ID alone does not guarantee confirmation.","نراجع التحويل يدويًا قبل تأكيد الصفحة. رقم المعاملة وحده لا يضمن اعتماد الطلب.")}</p>
    <p>${t("Never share your wallet recovery phrase, password, or payment card details.","لا تشارك عبارة استرداد المحفظة أو كلمة المرور أو بيانات البطاقة.")}</p>
    <script>
      const field=document.getElementById('wallet'), status=document.getElementById('copy-state');
      document.getElementById('copy').addEventListener('click',async()=>{
        try{await navigator.clipboard.writeText(field.value);status.textContent=${JSON.stringify(t("Address copied.","تم نسخ العنوان."))}}
        catch{field.focus();field.select();status.textContent=${JSON.stringify(t("Copy the selected address manually.","انسخ العنوان المحدد يدويًا."))}}
      });
    </script>` : `
    <p><strong>${PRICE}</strong> · ${t("Planned fixed price for one personalized digital page.","السعر الثابت المقرر لصفحة رقمية شخصية واحدة.")}</p>
    <p>${t("Transfers are not open. Do not send funds. The site does not collect payments.","التحويل غير متاح الآن. لا ترسل أموالًا. الموقع لا يستقبل الدفعات.")}</p>
    <p>${t("Questions:","للاستفسار:")} <a dir="ltr" href="mailto:${SUPPORT}">${SUPPORT}</a></p>`;
  const html=`<!doctype html><html lang="${ar?"ar":"en"}" dir="${ar?"rtl":"ltr"}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>body{background:#101923;color:#f7f2e7;font:1.05rem/1.6 system-ui;margin:0}main{max-width:40rem;padding:1.5rem;margin:auto}a{color:#f5cf94;overflow-wrap:anywhere}label,input{display:block}input{box-sizing:border-box;width:100%;padding:.7rem;background:#172639;color:#fff;font:1rem monospace;border:1px solid #b38f56}button{margin-top:.6rem;padding:.55rem 1rem;background:#efd19c;color:#142134;border:0;border-radius:.4rem;font:inherit}</style><main><nav><a href="/">${t("Book preview","معاينة الكتاب")}</a> · <a href="?lang=${ar?"en":"ar"}">${t("العربية","English")}</a></nav><h1>${title}</h1>${instructions}</main></html>`;
  return new Response(request.method==="HEAD" ? null : html,{headers});
}
