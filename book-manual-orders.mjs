import {verifyBookManualReceipt,tronLogAddress} from "./book-manual-match.mjs";
const SUPPORT = "support@onehumanitybook.com";
const rc = r => Number(r?.meta?.changes);
const refOK = s => typeof s === "string" && /^BOH-[A-F0-9]{16}$/.test(s);
const plain = (s,n) => typeof s === "string" && s.trim().length > 0 && s.length <= n && !/[\x00-\x08\x0b-\x1f\x7f]/.test(s);

export async function initBookManualOrders(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS book_manual_orders_v1 (
    ref TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, email TEXT NOT NULL, name TEXT NOT NULL, country TEXT NOT NULL, message TEXT NOT NULL,
    lang TEXT NOT NULL, payer TEXT NOT NULL, issued INTEGER NOT NULL, expires INTEGER NOT NULL,
    state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open','paid','sending','accepted','review')),
    txid TEXT UNIQUE, provider_id TEXT UNIQUE
  )`).run();
}

// Owner-only entry point: confirm both inbox control and payer attribution beforehand.
export async function createBookManualOrder(db, record, now = Date.now()) {
  const {email,name,country,message,lang,payer} = record;
  if (!plain(email,254) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || !plain(name,100) || !plain(country,100) || !plain(message,2500)
    || !["en","ar"].includes(lang) || !tronLogAddress(payer)) return null;
  const id = crypto.randomUUID();
  const ref = "BOH-" + Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2,"0")).join("").toUpperCase();
  const expires = now + 86400000;
  await db.prepare("INSERT INTO book_manual_orders_v1 (ref,id,email,name,country,message,lang,payer,issued,expires) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .bind(ref,id,email,name,country,message,lang,payer,now,expires).run();
  return {ref,expires};
}

export async function matchBookManualOrder(db, {ref, txid, email}, getConfirmedReceipt, bookWallet, now = Date.now()) {
  if (!refOK(ref) || typeof txid !== "string" || !/^[a-f0-9]{64}$/i.test(txid)) return "bad-input";
  txid = txid.toLowerCase();
  const row = await db.prepare("SELECT payer,issued,expires,email,state FROM book_manual_orders_v1 WHERE ref=?").bind(ref).first();
  if (!row || row.state !== "open" || row.email !== email) return "review";
  let receipt;
  try { receipt = await getConfirmedReceipt(txid); } catch { return "provider-unavailable"; }
  const result = verifyBookManualReceipt(receipt,{reference:ref,txid,verifiedPayer:row.payer,issuedAt:row.issued,expiresAt:row.expires},bookWallet,now);
  if (result !== "matched") return result;
  const write = await db.prepare("UPDATE OR IGNORE book_manual_orders_v1 SET txid=?,state='paid' WHERE ref=? AND state='open' AND txid IS NULL").bind(txid,ref).run();
  return rc(write) === 1 ? "matched" : "review";
}

// No background auto-send: invoke only for the authenticated operator's
// specifically approved message, after independently reviewing the order.
export async function deliverBookManualOrder(db, ref, {render,send}) {
  if (!refOK(ref)) return "bad-input";
  const row = await db.prepare("SELECT ref,id,email,name,country,message,lang FROM book_manual_orders_v1 WHERE ref=? AND state='paid'").bind(ref).first();
  if (!row) return "hold";
  let pdf;
  try { pdf = await render(row); } catch { return "render-error"; }
  if (typeof pdf?.content !== "string" || !pdf.content.startsWith("JVBERi0") || pdf.content.length > 1000000) return "render-error";
  const claim = await db.prepare("UPDATE book_manual_orders_v1 SET state='sending' WHERE ref=? AND state='paid'").bind(ref).run();
  if (rc(claim) !== 1) return "hold";
  let providerId;
  try {
    providerId = await send({
      from:`The Book of Humanity <${SUPPORT}>`,reply_to:SUPPORT,to:[row.email],
      subject:row.lang === "ar" ? `كتاب البشرية: صفحتك الشخصية (${ref})` : `Book of Humanity: your personal page (${ref})`,
      text:row.lang === "ar" ? "تم تأكيد تحويلك. تجد صفحتك الشخصية في المرفق. لن ننشر محتواها دون موافقة منفصلة منك." : "Your transfer was verified. Your personal page is attached. We will not publish it without your separate consent.",
      attachments:[{filename:`${ref}.pdf`,content:pdf.content}]
    }, `book-manual-${ref}`);
  } catch { /* An ambiguous send must be reconciled privately, never retried automatically. */ }
  const accepted = typeof providerId === "string" && /^[a-zA-Z0-9-]{1,100}$/.test(providerId);
  const state = accepted ? "accepted" : "review";
  await db.prepare("UPDATE book_manual_orders_v1 SET state=?,provider_id=? WHERE ref=? AND state='sending'").bind(state,accepted?providerId:null,ref).run();
  return state;
}
