// Bluesky (AT Protocol): a post with a link facet, a hashtag facet and a link card (app.bsky.embed.external with the page's picture as the thumbnail).
// Logs in with an APP PASSWORD (Bluesky Settings > Privacy and security > App passwords), never the account password. Secrets: BLUESKY_HANDLE, BLUESKY_APP_PASSWORD
// (optional BLUESKY_SERVICE, default https://bsky.social: the account's PDS).
// Rules it follows (sources in pipeline/social/README.md): the account labels itself "bot" (setup), posts on its own schedule only and never replies, follows, likes or
// mentions anyone, stays far under the write limits (5,000 points an hour and 35,000 a day, a post costs 3), and one login per run (30 a 5 minutes, 300 a day).
// Offsets of facets are UTF-8 BYTE positions, the length limit is 300 GRAPHEMES.
export const LIMIT = 300;
const seg = new Intl.Segmenter("en", { granularity: "grapheme" });
export const graphemes = (s) => [...seg.segment(s)].length;
const enc = new TextEncoder(), bytes = (s) => enc.encode(s).length;

/** the cut of a sentence that fits `room` graphemes (at a word, with an ellipsis) */
export function fitSentence(s, room) {
  if (graphemes(s) <= room) return s;
  const g = [...seg.segment(s)].map((x) => x.segment);
  return g.slice(0, room - 1).join("").replace(/\s+\S*$/, "") + "…";
}

/** the record of one post: the sentence, then the page address (a link facet) and one hashtag (a tag facet), and the link card */
export function buildPost(c, createdAt, thumb) {
  const disp = c.url.replace(/^https?:\/\//, ""), tail = "\n" + disp + (c.tag ? " #" + c.tag : "");
  const sentence = fitSentence(c.text, LIMIT - graphemes(tail));
  const text = sentence + tail, linkStart = bytes(sentence + "\n"), facets = [{ index: { byteStart: linkStart, byteEnd: linkStart + bytes(disp) }, features: [{ $type: "app.bsky.richtext.facet#link", uri: c.url }] }];
  if (c.tag) { const s = bytes(sentence + "\n" + disp + " "); facets.push({ index: { byteStart: s, byteEnd: s + bytes("#" + c.tag) }, features: [{ $type: "app.bsky.richtext.facet#tag", tag: c.tag }] }); }
  const external = { uri: c.url, title: c.title.slice(0, 200), description: c.desc.slice(0, 300) };
  if (thumb) external.thumb = thumb;
  return { $type: "app.bsky.feed.post", text, facets, embed: { $type: "app.bsky.embed.external", external }, langs: ["en"], createdAt };
}

/** an answer from the platform that says the post was not made (definite: true) or a failure whose outcome is not known (definite: false) */
export class PostError extends Error { constructor(msg, definite, status) { super(msg); this.definite = definite; this.status = status; } }

export class Bluesky {
  constructor({ handle, password, service }) { this.handle = handle; this.password = password; this.service = (service || "https://bsky.social").replace(/\/+$/, ""); }
  async call(method, path, { body, headers, raw } = {}) {
    let r;
    try {
      r = await fetch(this.service + "/xrpc/" + path, { method, headers: { "user-agent": "Earthdar/1.0 (+https://earthdar.com)", ...(this.jwt ? { authorization: "Bearer " + this.jwt } : {}), ...(raw ? {} : body ? { "content-type": "application/json" } : {}), ...(headers || {}) }, body: raw ? body : body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000) });
    } catch (e) { throw new PostError("Bluesky " + path + ": " + e.message, false); }
    const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {}
    if (!r.ok) throw new PostError("Bluesky " + path + ": " + r.status + " " + ((j && (j.message || j.error)) || text.slice(0, 120)), true, r.status);
    return j;
  }
  async login() { const s = await this.call("POST", "com.atproto.server.createSession", { body: { identifier: this.handle, password: this.password } }); this.jwt = s.accessJwt; this.did = s.did; return s; }
  async uploadImage(bytesArr, type) { return (await this.call("POST", "com.atproto.repo.uploadBlob", { body: bytesArr, raw: true, headers: { "content-type": type } })).blob; }
  async post(record) { const r = await this.call("POST", "com.atproto.repo.createRecord", { body: { repo: this.did, collection: "app.bsky.feed.post", record } }); return r.uri; }
  /** one-time profile: display name, description, picture and the "bot" self-label (the AT Protocol bot guide); keeps what the profile has otherwise (banner) */
  async setupProfile({ name, description, avatar }) {
    let cur = null, swap;
    try { const g = await this.call("GET", "com.atproto.repo.getRecord?repo=" + encodeURIComponent(this.did) + "&collection=app.bsky.actor.profile&rkey=self"); cur = g.value; swap = g.cid; } catch (e) { if (e.status !== 400 && e.status !== 404) throw e; }
    const rec = Object.assign({}, cur || {}, { $type: "app.bsky.actor.profile", displayName: name, description, labels: { $type: "com.atproto.label.defs#selfLabels", values: [{ val: "bot" }] } });
    if (avatar) rec.avatar = await this.uploadImage(avatar.bytes, avatar.type);
    await this.call("POST", "com.atproto.repo.putRecord", { body: { repo: this.did, collection: "app.bsky.actor.profile", rkey: "self", record: rec, ...(swap ? { swapRecord: swap } : {}) } });
  }
}
