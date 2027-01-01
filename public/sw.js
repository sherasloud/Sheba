// Nothing registers this worker any more. Phones that installed the old cache-first version
// keep seeing outdated pages, so this one clears its caches and removes itself.
self.addEventListener("install", () => self.skipWaiting())
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.map((name) => caches.delete(name))))
      .then(() => self.registration.unregister()),
  )
})
