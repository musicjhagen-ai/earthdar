// Mastodon: a status with the page address (the instance builds the link card from the page's own Open Graph tags, so nothing is uploaded) and one hashtag.
// Secrets: MASTODON_INSTANCE (a host such as mastodon.social), MASTODON_TOKEN (Preferences > Development > New application, scopes profile (to read the bot flag)
// and write:statuses; the one-time profile setup also needs write:accounts). The account must have the BOT FLAG: a run refuses to post while the account is not flagged (the instance rules and
// Mastodon's own docs ask for it). Posts only: no replies, boosts, favorites, follows or mentions. An Idempotency-Key per post, so a retry within an hour cannot duplicate.
import { createHash } from "node:crypto";
import { PostError, graphemes, fitSentence } from "./bluesky.mjs";

const HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i;
export function instanceUrl(s) {
  const host = String(s || "").trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  if (/^(localhost|127\.0\.0\.1)(:\d{2,5})?$/.test(host)) return "http://" + host;   // a test server on this computer
  if (!HOST.test(host)) throw new Error("MASTODON_INSTANCE must be a host name such as mastodon.social");
  return "https://" + host;
}

/** the status text: sentence, blank line, address, blank line, hashtag. The address counts as `urlLen` characters (23 on Mastodon), whatever its length. */
export function buildStatus(c, max = 500, urlLen = 23) {
  const tail = "\n\n" + c.url + (c.tag ? "\n\n#" + c.tag : ""), fixed = graphemes(tail) - graphemes(c.url) + urlLen;
  return fitSentence(c.text, max - fixed) + tail;
}
export const idempotencyKey = (key, instance) => createHash("sha256").update("earthdar:" + instance + ":" + key).digest("hex").slice(0, 40);

export class Mastodon {
  constructor({ instance, token }) { this.base = instanceUrl(instance); this.token = token; }
  async call(method, path, { body, form } = {}, headers = {}) {
    let r;
    try {
      r = await fetch(this.base + path, { method, headers: { "user-agent": "Earthdar/1.0 (+https://earthdar.com)", authorization: "Bearer " + this.token, ...(body ? { "content-type": "application/json" } : {}), ...headers }, body: form || (body ? JSON.stringify(body) : undefined), signal: AbortSignal.timeout(30000) });
    } catch (e) { throw new PostError("Mastodon " + path + ": " + e.message, false); }
    const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {}
    if (!r.ok) throw new PostError("Mastodon " + path + ": " + r.status + " " + ((j && (j.error || j.message)) || text.slice(0, 120)), true, r.status);
    return j;
  }
  async verify() { this.me = await this.call("GET", "/api/v1/accounts/verify_credentials"); return this.me; }
  async limits() {
    try { const i = await this.call("GET", "/api/v2/instance"); const s = i.configuration && i.configuration.statuses; return { max: (s && s.max_characters) || 500, urlLen: (s && s.characters_reserved_per_url) || 23 }; } catch { return { max: 500, urlLen: 23 }; }
  }
  async post(status, idemKey) {
    const r = await this.call("POST", "/api/v1/statuses", { body: { status, visibility: "public", language: "en" } }, { "idempotency-key": idemKey });
    return r.url || r.id;
  }
  /** one-time profile: display name, bio, the website field, the bot flag, a profile picture. Needs the write:accounts scope. */
  async setupProfile({ name, note, fields, avatar }) {
    const f = new FormData();
    f.set("display_name", name); f.set("note", note); f.set("bot", "true"); f.set("discoverable", "true");
    fields.forEach(([k, v], i) => { f.set("fields_attributes[" + i + "][name]", k); f.set("fields_attributes[" + i + "][value]", v); });
    if (avatar) f.set("avatar", new Blob([avatar.bytes], { type: avatar.type }), "earthdar.png");
    return this.call("PATCH", "/api/v1/accounts/update_credentials", { form: f });
  }
}
