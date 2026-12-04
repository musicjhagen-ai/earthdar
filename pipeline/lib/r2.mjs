/* Writing one object into the R2 bucket earthdar-gfs with the Cloudflare REST API (plain fetch, no npm install), the way pipeline/events/build-events.mjs does.
   Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID (the GitHub Actions already have them). Without them putR2 throws, so a local run should not pass --upload. */
const base = () => {
  const t = process.env.CLOUDFLARE_API_TOKEN, a = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!t || !a) throw new Error("CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are needed to upload");
  return ["https://api.cloudflare.com/client/v4/accounts/" + a + "/r2/buckets/earthdar-gfs/objects/", t];
};

/** Store `body` (string or Uint8Array) under `key`. cacheControl is kept on the object and sent to browsers by the Worker. */
export async function putR2(key, body, contentType, cacheControl) {
  const [url, token] = base();
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url + encodeURIComponent(key), { method: "PUT", headers: { authorization: "Bearer " + token, "content-type": contentType, "cache-control": cacheControl }, body, signal: AbortSignal.timeout(60000) });
      if (r.ok) return;
      if (i === 2) throw new Error("R2 write " + key + ": " + r.status + " " + (await r.text()).slice(0, 200));
    } catch (e) { if (i === 2) throw e; }
    await new Promise((res) => setTimeout(res, 2000 * (i + 1)));
  }
}

/** The JSON stored under `key`, or null when there is none. */
export async function getR2Json(key) {
  const [url, token] = base();
  const r = await fetch(url + encodeURIComponent(key), { headers: { authorization: "Bearer " + token }, signal: AbortSignal.timeout(60000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error("R2 read " + key + ": " + r.status);
  return r.json();
}
