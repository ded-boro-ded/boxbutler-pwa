/* Офлайн-кэш оболочки. Сеть Telegram не кэшируем. */
const CACHE = "butler-mobile-v178";
const ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./climate.js",
  "./dfbox-alarms.js",
  "./link-check.js",
  "./quick-actions.js",
  "./tgrelay.js",
  "./relay-queue.js",
  "./state-revision.js",
  "./charging.js",
  "./assets/byn-sign.svg",
  "./cars.js",
  "./assets/box-interior.webp",
  "./assets/gu-screen-default.webp",
  "./box_car.js",
  "./bot.js",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./vendor/leaflet/leaflet.css",
  "./vendor/leaflet/leaflet.js",
  "./vendor/leaflet/images/marker-icon.png",
  "./vendor/leaflet/images/marker-icon-2x.png",
  "./vendor/leaflet/images/marker-shadow.png",
  "./vendor/leaflet/images/layers.png",
  "./vendor/leaflet/images/layers-2x.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== "GET") return;
  event.respondWith(
    caches.match(event.request).then((hit) => {
      if (hit) return hit;
      return fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
          return response;
        })
        .catch(() => caches.match("./index.html"));
    })
  );
});
