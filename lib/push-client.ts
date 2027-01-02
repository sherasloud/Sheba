export type PushState = "on" | "off" | "blocked" | "install" | "unsupported"

const isSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window

/** iPhone allows notifications only for a web app opened from the Home Screen. */
const needsInstall = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) && !window.matchMedia("(display-mode: standalone)").matches

async function currentSubscription() {
  const registration = await navigator.serviceWorker.getRegistration("/")
  return (await registration?.pushManager.getSubscription()) ?? null
}

function send(method: "POST" | "DELETE", body: object) {
  return fetch("/api/push", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
}

async function saveOnServer(subscription: PushSubscription): Promise<boolean> {
  const { endpoint, keys } = subscription.toJSON()
  return (await send("POST", { endpoint, p256dh: keys?.p256dh, auth: keys?.auth })).ok
}

/** Also saves the phone again, in case the server lost it. */
export async function readPushState(): Promise<PushState> {
  if (!isSupported()) return needsInstall() ? "install" : "unsupported"
  if (Notification.permission === "denied") return "blocked"
  const subscription = await currentSubscription()
  return subscription && (await saveOnServer(subscription)) ? "on" : "off"
}

/** Call straight from a tap: phones ignore a permission request made any other way. */
export async function enablePush(): Promise<PushState> {
  const permission = await Notification.requestPermission()
  if (permission !== "granted") return permission === "denied" ? "blocked" : "off"

  const response = await fetch("/api/push", { cache: "no-store" })
  if (!response.ok) throw new Error("Push key unavailable")
  const { publicKey } = await response.json()

  await navigator.serviceWorker.register("/sw.js", { scope: "/" })
  const registration = await navigator.serviceWorker.ready
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey }))
  if (!(await saveOnServer(subscription))) throw new Error("Push could not be saved")
  return "on"
}

/** Also used at logout, so the next person on this phone never sees this account's money. */
export async function disablePush(): Promise<PushState> {
  const subscription = isSupported() ? await currentSubscription() : null
  if (subscription) {
    await send("DELETE", { endpoint: subscription.endpoint }).catch(() => {})
    await subscription.unsubscribe()
  }
  return "off"
}
