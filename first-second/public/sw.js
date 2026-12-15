const CACHE="first-second-shell-v2";const SHELL=["/","/manifest.webmanifest","/icon.svg","/offline.html"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("first-second-shell-")&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",e=>{const r=e.request,u=new URL(r.url);if(r.method!=="GET"||u.origin!==self.location.origin||u.pathname.startsWith("/api/"))return;if(r.mode==="navigate"){e.respondWith(fetch(r).catch(()=>caches.match("/offline.html")));return}if(!SHELL.includes(u.pathname))return;e.respondWith(fetch(r).catch(()=>caches.match(u.pathname)))});
