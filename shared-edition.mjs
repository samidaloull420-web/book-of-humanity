// Private edition snapshot. No sale, publication or auction authorization.
// A bounded candidate may be built only after the campaign's end and editorial review.
// Snapshot contents are separate from mutable submissions. Revocation blocks all reads.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_CANDIDATE_ENTRIES=1000;
export async function initEdition(db){
 await db.batch([
 db.prepare("CREATE TABLE IF NOT EXISTS edition_manifest_v15(id TEXT PRIMARY KEY,created_at INTEGER NOT NULL,entry_count INTEGER NOT NULL,state TEXT NOT NULL CHECK(state IN ('candidate','sealed','revoked')),sha256 TEXT)"),
 db.prepare("CREATE TABLE IF NOT EXISTS edition_entries_v15(edition_id TEXT NOT NULL REFERENCES edition_manifest_v15(id),position INTEGER NOT NULL,invoice_id TEXT NOT NULL REFERENCES shared_invoices_v15(id),name TEXT NOT NULL,country TEXT NOT NULL,message TEXT NOT NULL,lang TEXT NOT NULL,PRIMARY KEY(edition_id,position),UNIQUE(edition_id,invoice_id))"),
 db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS edition_single_sealed_v15 ON edition_manifest_v15(state) WHERE state='sealed'"),
 db.prepare("CREATE TRIGGER IF NOT EXISTS edition_entries_no_update_v15 BEFORE UPDATE ON edition_entries_v15 BEGIN SELECT RAISE(ABORT,'immutable snapshot'); END"),
 db.prepare("CREATE TRIGGER IF NOT EXISTS edition_entries_no_insert_v15 BEFORE INSERT ON edition_entries_v15 WHEN (SELECT state FROM edition_manifest_v15 WHERE id=NEW.edition_id)<>'candidate' BEGIN SELECT RAISE(ABORT,'sealed snapshot'); END"),
 db.prepare("CREATE TRIGGER IF NOT EXISTS edition_entries_no_delete_v15 BEFORE DELETE ON edition_entries_v15 WHEN (SELECT state FROM edition_manifest_v15 WHERE id=OLD.edition_id)<>'revoked' BEGIN SELECT RAISE(ABORT,'active snapshot'); END")
 ]);
}
export async function createEditionCandidate(db,{id,campaignEnd,now=Date.now()}){
 if(!uuid.test(id)||!Number.isSafeInteger(now)||!Number.isSafeInteger(campaignEnd)||campaignEnd>now||campaignEnd<=0)throw Error("invalid candidate or ongoing campaign");
 const q=await db.batch([
 db.prepare("INSERT OR IGNORE INTO edition_manifest_v15(id,created_at,entry_count,state) SELECT ?,?,COUNT(*),'candidate' FROM shared_invoices_v15 i JOIN editorial_decisions_v15 m ON m.invoice_id=i.id WHERE i.state='paid' AND m.state='approved' HAVING COUNT(*) BETWEEN 1 AND ? AND NOT EXISTS(SELECT 1 FROM shared_invoices_v15 x LEFT JOIN editorial_decisions_v15 y ON y.invoice_id=x.id WHERE x.state='paid' AND (y.state IS NULL OR y.state='needs-correction')) AND NOT EXISTS(SELECT 1 FROM edition_manifest_v15 WHERE state IN ('candidate','sealed'))").bind(id,now,MAX_CANDIDATE_ENTRIES),
 db.prepare("INSERT INTO edition_entries_v15(edition_id,position,invoice_id,name,country,message,lang) SELECT ?,ROW_NUMBER() OVER(ORDER BY d.id),d.id,d.name,d.country,d.message,d.lang FROM shared_invoices_v15 i JOIN editorial_decisions_v15 m ON m.invoice_id=i.id JOIN direct_verified_drafts_v15 d ON d.id=i.id WHERE i.state='paid' AND m.state='approved' AND changes()=1 AND EXISTS(SELECT 1 FROM edition_manifest_v15 WHERE id=? AND state='candidate')").bind(id,id)
 ]);
 return Number(q[0].meta?.changes)===1;
}
export async function editionPage(db,{id,after=0,limit=100}){
 if(!uuid.test(id)||!Number.isSafeInteger(after)||after<0||!Number.isInteger(limit)||limit<1||limit>100)throw Error("invalid page");
 const q=await db.prepare("SELECT e.position,e.name,e.country,e.message,e.lang FROM edition_entries_v15 e JOIN edition_manifest_v15 m ON m.id=e.edition_id WHERE e.edition_id=? AND m.state IN ('candidate','sealed') AND e.position>? ORDER BY e.position LIMIT ?").bind(id,after,limit).all();
 const rows=q.results||[];return {entries:rows,next:rows.length===limit?rows.at(-1).position:null};
}
// Canonical manifest digest uses JSON arrays with fixed field order and length-prefixed entries.
// The bounded candidate is read entirely before sealing. Recheck eligibility in the seal statement.
export async function sealEdition(db,id){
 if(!uuid.test(id))throw Error("invalid id");
 const m=await db.prepare("SELECT entry_count,state FROM edition_manifest_v15 WHERE id=?").bind(id).first();
 if(m?.state!=="candidate"||m.entry_count<1||m.entry_count>MAX_CANDIDATE_ENTRIES)return null;
 let after=0,parts=["THE BOOK OF HUMANITY / edition-v11\n"],count=0;
 while(true){const p=await editionPage(db,{id,after});for(const e of p.entries){const v=JSON.stringify([e.position,e.name,e.country,e.message,e.lang]);parts.push(new TextEncoder().encode(v).length+":"+v+"\n");count++;}if(p.next===null)break;after=p.next;if(count>MAX_CANDIDATE_ENTRIES)throw Error("oversized candidate");}
 if(count!==m.entry_count)return null;
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(parts.join("")))),x=>x.toString(16).padStart(2,"0")).join("");
 const q=await db.prepare("UPDATE edition_manifest_v15 SET state='sealed',sha256=? WHERE id=? AND state='candidate' AND entry_count=? AND NOT EXISTS(SELECT 1 FROM edition_entries_v15 e LEFT JOIN shared_invoices_v15 i ON i.id=e.invoice_id LEFT JOIN editorial_decisions_v15 d ON d.invoice_id=e.invoice_id WHERE e.edition_id=? AND (i.state IS NOT 'paid' OR d.state IS NOT 'approved')) AND NOT EXISTS(SELECT 1 FROM shared_invoices_v15 i JOIN editorial_decisions_v15 d ON d.invoice_id=i.id WHERE i.state='paid' AND d.state='approved' AND NOT EXISTS(SELECT 1 FROM edition_entries_v15 e WHERE e.edition_id=? AND e.invoice_id=i.id)) AND NOT EXISTS(SELECT 1 FROM shared_invoices_v15 i LEFT JOIN editorial_decisions_v15 d ON d.invoice_id=i.id WHERE i.state='paid' AND (d.state IS NULL OR d.state='needs-correction'))").bind(digest,id,count,id,id).run();
 return Number(q.meta?.changes)===1?digest:null;
}
export async function revokeEdition(db,id){
 if(!uuid.test(id))throw Error("invalid id");
 const q=await db.prepare("UPDATE edition_manifest_v15 SET state='revoked' WHERE id=? AND state IN ('candidate','sealed')").bind(id).run();return Number(q.meta?.changes)===1;
}
