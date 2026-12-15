const enc=new TextEncoder(),dec=new TextDecoder();
const headers={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers});
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join("");
const digest=async(s)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(s))),x=>x.toString(16).padStart(2,"0")).join("");
const validToken=s=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
const b64=b=>btoa(String.fromCharCode(...b));
const un64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function key(env){const raw=un64(env.GIFT_ENCRYPTION_KEY||"");if(raw.length!==32)throw Error("Missing key");return crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt","decrypt"])}
async function seal(g,env,id){const iv=crypto.getRandomValues(new Uint8Array(12));return b64(iv)+":"+b64(new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(id)},await key(env),enc.encode(JSON.stringify(g)))))}
async function unseal(s,env,id){const [iv,ct]=s.split(":");return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:un64(iv),additionalData:enc.encode(id)},await key(env),un64(ct))))}
export function midnight(z){if(typeof z!=="string"||z.length>80)throw Error("timezone");let guess=Date.UTC(2027,0,1);const target=guess,fmt=new Intl.DateTimeFormat("en-GB",{timeZone:z,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});for(let i=0;i<4;i++){const p=Object.fromEntries(fmt.formatToParts(new Date(guess)).map(a=>[a.type,a.value]));const seen=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);if(seen===target)return guess;guess+=target-seen}throw Error("timezone")}
async function body(req){const reader=req.body?.getReader();if(!reader)throw Error("body");let bytes=0,parts=[];for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.length;if(bytes>12000){await reader.cancel();throw Error("size")}parts.push(value)}const data=new Uint8Array(bytes);let off=0;for(const p of parts){data.set(p,off);off+=p.length}return JSON.parse(dec.decode(data))}
const clean=(s,max)=>typeof s==="string"&&s.trim().length>0&&s.trim().length<=max?s.trim():null;
const langs=new Set(["en","ar","es","pt","fr","zh","hi","ru","de","tr","id","ja","ko","it","bn","ur"]);
async function captcha(response,env,hostname){if(typeof response!=="string"||response.length>2048||!env.TURNSTILE_SECRET)return false;const data=new URLSearchParams({secret:env.TURNSTILE_SECRET,response});const r=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",body:data});if(!r.ok)return false;const x=await r.json();return x.success===true&&x.hostname===hostname&&x.action==="create_gift"}
export default {async fetch(req,env){const u=new URL(req.url);if(!u.pathname.startsWith("/api/"))return env.ASSETS.fetch(req);
try{
if(req.method==="GET"&&u.pathname==="/api/config")return json({freeEnabled:env.FREE_GIFTS_ENABLED==="true"&&!!env.TURNSTILE_SITE_KEY,siteKey:env.TURNSTILE_SITE_KEY||"",paymentsEnabled:false,serverNow:Date.now()});
if(req.method!=="POST")return json({error:"method"},405);
if(req.headers.get("Origin")!==u.origin)return json({error:"origin"},403);
if(!req.headers.get("content-type")?.startsWith("application/json"))return json({error:"content_type"},415);
let b;try{b=await body(req)}catch{return json({error:"invalid_body"},400)}if(!b||typeof b!=="object")return json({error:"invalid_body"},400);
if(u.pathname==="/api/gifts"){
if(env.FREE_GIFTS_ENABLED!=="true")return json({error:"reservations_closed"},503);
const from=clean(b.from,60),to=clean(b.to,60),msg=clean(b.msg,500),lang=langs.has(b.lang)?b.lang:"en";let release;try{release=midnight(b.tz)}catch{return json({error:"invalid_timezone"},400)}
if(!from||!to||!msg||b.consent!==true)return json({error:"invalid_fields"},400);
if(Date.now()>=release)return json({error:"event_started"},409);
if(!await captcha(b.captcha,env,u.hostname))return json({error:"verification_failed"},403);
const access=token(),manage=token(),id=await digest(access),manageHash=await digest(manage),now=Date.now(),expires=Date.UTC(2027,1,1);
const ciphertext=await seal({from,to,msg,tz:b.tz,lang},env,id);
await env.DB.prepare("INSERT INTO gifts(id,manage_hash,ciphertext,release_at,expires_at,created_at) VALUES(?,?,?,?,?,?)").bind(id,manageHash,ciphertext,release,expires,now).run();
return json({status:"free_created",access,manage,releaseAt:release,expiresAt:expires},201)
}
if(u.pathname==="/api/open"){
if(!validToken(b.access))return json({error:"not_found"},404);
const id=await digest(b.access),r=await env.DB.prepare("SELECT ciphertext,release_at,expires_at FROM gifts WHERE id=?").bind(id).first(),now=Date.now();
if(!r||now>=r.expires_at)return json({error:"not_found"},404);
if(now<r.release_at)return json({status:"locked",releaseAt:r.release_at,serverNow:now});
return json({status:"opened",gift:await unseal(r.ciphertext,env,id),releaseAt:r.release_at,serverNow:now});
}
if(u.pathname==="/api/delete"){
if(!validToken(b.manage))return json({error:"not_found"},404);
await env.DB.prepare("DELETE FROM gifts WHERE manage_hash=?").bind(await digest(b.manage)).run();
return json({status:"deleted_if_present"})
}
if(u.pathname==="/api/checkout"||u.pathname==="/api/payment-webhook")return json({error:"payments_disabled"},503);
return json({error:"not_found"},404)
}catch(e){return json({error:"service_unavailable"},503)}},
async scheduled(event,env,ctx){ctx.waitUntil(env.DB.prepare("DELETE FROM gifts WHERE expires_at<=?").bind(Date.now()).run())}
};