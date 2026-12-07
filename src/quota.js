// Counts the real requests one free upstream gets from us per UTC day (R2 earthdar-owner, quota/<name>/<day>.json) and emails the owner ONCE
// when a day first reaches the warning line, with a ready-to-send letter to the provider. The Worker can only mail the owner (Email Routing),
// so the letter is forwarded by hand. A lost count in a race only makes the number a little low.
const FROM = "noreply@earthdar.com";

export const ADSB = {
  name: "adsb", warn: 400, limit: 500, to: "info@adsb.lol",
  subject: "Earthdar flights: {n} requests to adsb.lol today (free limit 500)",
  letter: [
    "Subject: Permission and a key for earthdar.com", "",
    "Hi,", "",
    "I run earthdar.com, a free live Earth map. Its flight page shows aircraft from your API (the /v2/point route), with the credit",
    "\"adsb.lol, ODbL 1.0\" on the map. Requests go through my server, which caches them, and we are now close to the 500 a day that",
    "the API allows without a key.", "",
    "Two questions:",
    "1. The site carries ads. Is that use of the API all right with you?",
    "2. Could I get an API key, and which sponsor plan fits about 1,000 to 5,000 requests a day? I am glad to pay for it.", "",
    "Thank you for running an open feed.", "",
    "Joe Hagen", "earthdar.com",
  ],
};

export async function countUpstream(env, q) {
  try {
    const store = env.OWNER; if (!store) return;
    const day = new Date().toISOString().slice(0, 10), key = "quota/" + q.name + "/" + day + ".json";
    const cur = await store.get(key), n = ((cur ? (await cur.json()).n : 0) || 0) + 1;
    if (n > q.limit * 20) return;                                   // enough is known; stop writing
    await store.put(key, JSON.stringify({ n }), { httpMetadata: { contentType: "application/json" } });
    if (n < q.warn) return;
    const flag = "quota/" + q.name + "/alerted.json";
    if (await store.get(flag)) return;
    await store.put(flag, JSON.stringify({ day, n }));               // before the mail: never two mails
    const to = String(env.OWNER_EMAIL || "").trim();
    if (!env.MAIL || !/^[^\s<>"'\r\n@]+@[^\s<>"'\r\n@]+\.[^\s<>"'\r\n@]+$/.test(to)) return;
    const { EmailMessage } = await import("cloudflare:email");
    const raw = [
      "From: Earthdar <" + FROM + ">", "To: " + to, "Subject: " + q.subject.replace("{n}", n), "Message-ID: <" + crypto.randomUUID() + "@earthdar.com>",
      "Date: " + new Date().toUTCString(), "MIME-Version: 1.0", "Content-Type: text/plain; charset=utf-8", "",
      "Earthdar sent " + n + " requests to " + q.name + " today (" + day + " UTC). The free limit is " + q.limit + " a day.", "",
      "The letter below is ready to send to " + q.to + ". Copy it into a new email from your own address.", "",
      "----------", ...q.letter, "----------", "",
      "This notice is sent once.", "",
    ].join("\r\n");
    await env.MAIL.send(new EmailMessage(FROM, to, raw));
  } catch (e) { console.log("quota: " + e.message); }
}
