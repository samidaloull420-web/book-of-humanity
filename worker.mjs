// Initial service layer. Sales and data collection stay disabled.
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/api/status" && ["GET", "HEAD"].includes(request.method)) {
      return new Response(request.method === "HEAD" ? null : JSON.stringify({
        service: "book-of-humanity", version: "0.3", mode: "preview", checkoutEnabled: false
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
