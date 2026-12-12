// Read-only verification for inbox-originated Book orders. The caller must
// verify account/email control and the sender attribution before setting payer.
import { decodeBase58, getBytes, sha256, toBeHex } from "ethers";

const CONTRACT = "a614f803b6fd780986a42c78ec9c7f77e6ded13c";
const TRANSFER = "ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const CAMPAIGN = "TXbk4xLduGjzcDdqg5iyVkzxrxbbA7hMV1";
const hex64 = value => typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
const hex40 = value => typeof value === "string" && /^[a-f0-9]{40}$/i.test(value);

export function tronLogAddress(address) {
  if (typeof address !== "string" || !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) return null;
  try {
    const encoded = toBeHex(decodeBase58(address), 25), bytes = getBytes(encoded);
    if (bytes[0] !== 65 || sha256(sha256(bytes.slice(0, 21))).slice(2, 10) !== encoded.slice(-8)) return null;
    return encoded.slice(4, 44);
  } catch { return null; }
}

export function verifyBookManualReceipt(receipt, order, bookWallet, now = Date.now()) {
  if (!order || !hex64(order.txid) || !/^BOH-[A-Z0-9]{16}$/.test(order.reference ?? "")
    || !Number.isSafeInteger(order.issuedAt) || !Number.isSafeInteger(order.expiresAt)
    || !Number.isSafeInteger(now) || order.issuedAt >= order.expiresAt) return "invalid-order";
  const payee = bookWallet === CAMPAIGN ? null : tronLogAddress(bookWallet);
  if (!payee) return "invalid-book-wallet";
  const payer = tronLogAddress(order.verifiedPayer);
  if (!payer || payer === payee) return "attribution-required";
  if (!hex64(receipt?.id) || receipt.id.toLowerCase() !== order.txid.toLowerCase()
    || !Number.isSafeInteger(receipt.blockNumber) || receipt.blockNumber <= 0) return "not-confirmed";
  if (receipt.result === "FAILED" || receipt.receipt?.result !== "SUCCESS") return "execution-failed";
  const time = receipt.blockTimeStamp;
  if (!Number.isSafeInteger(time) || time < order.issuedAt || time > order.expiresAt || time > now) return "outside-window";
  const logs = Array.isArray(receipt.log) ? receipt.log.filter(log => hex40(log?.address) &&
    log.address.toLowerCase() === CONTRACT && Array.isArray(log.topics) &&
    hex64(log.topics[0]) && log.topics[0].toLowerCase() === TRANSFER) : [];
  if (logs.length !== 1) return "no-unique-usdt-transfer";
  const {topics, data} = logs[0];
  if (topics.length !== 3 || !topics.slice(1).every(v => hex64(v) && v.startsWith("0".repeat(24))) || !hex64(data)) return "malformed-transfer";
  if (topics[2].slice(24).toLowerCase() !== payee) return "wrong-recipient";
  if (topics[1].slice(24).toLowerCase() !== payer) return "wrong-payer";
  if (BigInt("0x" + data) !== 10000000n) return "wrong-amount";
  return "matched";
}
