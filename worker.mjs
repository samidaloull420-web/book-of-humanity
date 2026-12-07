// Initial service layer. Sales and data collection stay disabled.
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/api/status" && ["GET", "HEAD"].includes(request.method)) {
      let databaseReady = false;
      try {
        const result = await env.DB.prepare("SELECT COUNT(*) AS total FROM sqlite_schema WHERE type = 'table' AND name IN ('orders', 'payments', 'pages', 'mail_outbox')").first();
        databaseReady = Number(result?.total) === 4;
      } catch { /* Keep internal errors and credentials private. */ }
      return new Response(request.method === "HEAD" ? null : JSON.stringify({
        service: "book-of-humanity", version: "0.4", mode: "preview", checkoutEnabled: false, databaseReady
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
