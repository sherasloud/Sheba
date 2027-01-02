// Shows phone notifications. It has no fetch handler on purpose: an old version cached pages
// and kept showing outdated ones, so this one also clears those caches.
self.addEventListener("install", () => self.skipWaiting())
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener("push", (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    // Still show something: phones switch notifications off for apps that stay silent.
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "সেবা", {
      body: data.body || "নতুন বিজ্ঞপ্তি এসেছে",
      icon: "/images/sheba-cloud-logo-192.png",
      data: { url: data.url || "/inbox?tab=notifications" },
    }),
  )
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const url = event.notification.data.url
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
      const open = windows[0]
      if (!open) return self.clients.openWindow(url)
      await open.focus()
      return open.navigate(url).catch(() => undefined)
    }),
  )
})
