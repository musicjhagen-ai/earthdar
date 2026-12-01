/* Test harness only: a tiny Worker that exposes src/lightning.js so that `wrangler dev -c wrangler.test.toml --test-scheduled` can run it
   against a local (simulated) R2 bucket. Not deployed. */
import { buildLightning, serveLightning } from "../../src/lightning.js";
export default {
  async fetch(request, env) {
    const u = new URL(request.url);
    if (u.pathname === "/build") return Response.json(await buildLightning(env));
    return serveLightning(request, env);
  },
  scheduled(event, env, ctx) { ctx.waitUntil(buildLightning(env)); },
};
