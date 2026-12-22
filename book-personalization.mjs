// No email, payment amount, or provider identifier is accepted from the public draft.
export const bookDraftSchema = "CREATE TABLE IF NOT EXISTS book_paddle_sandbox_drafts(order_id TEXT PRIMARY KEY, name TEXT NOT NULL, country TEXT NOT NULL, message TEXT NOT NULL, lang TEXT NOT NULL CHECK(lang IN ('ar','en')))";
const fields = ['name','country','message','lang','consent'];
export function validateBookDraft(data){
 if(!data||fields.some(k=>data.getAll(k).length!==1)||data.get('consent')!=='yes')return null;
 const clean=(key)=>data.get(key).normalize('NFC').replace(/\r\n?/g,'\n').trim();
 const name=clean('name'),country=clean('country'),message=clean('message'),lang=data.get('lang');
 const forbidden=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u;
 if(!name||name.length>50||country.length>45||!message||message.length>500||
  !['ar','en'].includes(lang)||[name,country,message].some(v=>forbidden.test(v))||/[\n\t]/u.test(name+country))return null;
 return {name,country,message,lang};
}
export async function putSandboxDraft(db,id,draft){
 const result=await db.prepare('INSERT OR IGNORE INTO book_paddle_sandbox_drafts(order_id,name,country,message,lang) VALUES(?,?,?,?,?)').bind(id,draft.name,draft.country,draft.message,draft.lang).run();
 return result.meta.changes===1||result.meta.changes===1n;
}
export async function getSandboxDraft(db,id){
 const result=await db.prepare('SELECT name,country,message,lang FROM book_paddle_sandbox_drafts WHERE order_id=?').bind(id).first();
 if(!result)return null;
 return validateBookDraft(new URLSearchParams({...result,consent:'yes'}));
}
