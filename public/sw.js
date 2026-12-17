const version = "ghest-shell-v2";
const files = [
  "/",
  "/index.html",
  "/app.js",
  "/calendar.js",
  "/style.css",
  "/Vazirmatn.woff2",
  "/manifest.webmanifest",
  "/icon192.png",
  "/icon512.png",
];
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(version)
      .then((c) => c.addAll(files))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("ghest-shell-") && k !== version)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== "GET" ||
    url.origin !== self.location.origin ||
    !files.includes(url.pathname)
  )
    return;
  event.respondWith(
    caches
      .open(version)
      .then(
        async (cache) =>
          (await cache.match(url.pathname)) || fetch(event.request),
      ),
  );
});

self.addEventListener("push", event => {
  event.waitUntil(self.registration.showNotification("installMates", {
    body: "امروز موعد پرداخت قسط دارید.", lang: "fa", dir: "rtl",
    tag: "installmate-due", icon: "/icon192.png"
  }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    for (const client of await self.clients.matchAll({type:"window"})) {
      if (new URL(client.url).origin === self.location.origin) return client.focus();
    }
    return self.clients.openWindow("/");
  })());
});
