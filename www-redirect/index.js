// www.earthdar.com -> https://earthdar.com, same path and query, 301 (2026-12-17, AdSense check: www served a full second copy of the site).
// A Worker of its own because the main Worker's pages are static files that Cloudflare serves without running any code, so a check in
// src/worker.js could never see a www page address. Deploy: cd www-redirect && npx wrangler deploy
export default {
  fetch(request) {
    const url = new URL(request.url);
    url.protocol = "https:";
    url.hostname = "earthdar.com";
    url.port = "";
    return new Response(null, { status: 301, headers: { Location: url.toString(), "Cache-Control": "public, max-age=86400" } });
  },
};
