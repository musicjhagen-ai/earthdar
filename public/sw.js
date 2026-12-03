/* Earthdar service worker: push alerts only (registered by public/js/alerts.js when someone switches an alert on). No offline caching, no fetch handler:
   every page and map tile still comes from the network as before. Payload (pipeline/push/send-push.mjs): { title, body?, url, tag } */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: e.data ? e.data.text() : "" }; }
  const url = typeof d.url === "string" && d.url.startsWith("/") ? d.url : "/";
  e.waitUntil(self.registration.showNotification(String(d.title || "Earthdar").slice(0, 120), {
    body: d.body ? String(d.body).slice(0, 200) : "",
    tag: d.tag ? String(d.tag).slice(0, 64) : undefined,
    icon: "/icons/icon-192.png",
    badge: "/icons/favicon-32.png",
    data: { url },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/", self.location.origin).href;
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of list) if (c.url === url && "focus" in c) return c.focus();
    return self.clients.openWindow(url);
  })());
});
