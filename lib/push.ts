import "server-only"
import { createHash } from "node:crypto"
import { after } from "next/server"
import { normalizePhone } from "@/lib/auth/session"
import { getDatabase } from "@/lib/db/mongodb"
import { createVapidKeys, encryptPush, vapidAuthorization, type VapidKeys } from "@/lib/push-crypto"

export interface PushSubscriptionInput {
  endpoint: string
  p256dh: string
  auth: string
}

interface PushDevice extends PushSubscriptionInput {
  _id: string // hash of the endpoint, so one phone is stored once
  phone: string
  updatedAt: Date
}

const MAX_DEVICES = 10
const SUBJECT = "https://shebabangladesh.vercel.app"

// Our server posts to this address, so accept only the real push services.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.apple\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/]

const deviceId = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex")

async function devices() {
  return (await getDatabase()).collection<PushDevice>("pushDevices")
}

export function isPushSubscription(value: unknown): value is PushSubscriptionInput {
  const input = value as PushSubscriptionInput | null
  if (typeof input?.endpoint !== "string" || typeof input.p256dh !== "string" || typeof input.auth !== "string") return false
  if (input.endpoint.length > 2000) return false
  try {
    const url = new URL(input.endpoint)
    if (url.protocol !== "https:" || url.port || !PUSH_HOSTS.some((host) => host.test(url.hostname))) return false
  } catch {
    return false
  }
  return Buffer.from(input.p256dh, "base64url").length === 65 && Buffer.from(input.auth, "base64url").length === 16
}

/** Created once and kept in Mongo; changing them would silence every phone. */
async function vapidKeys(): Promise<VapidKeys> {
  const secrets = (await getDatabase()).collection<VapidKeys & { _id: string }>("serverKeys")
  const saved = await secrets.findOneAndUpdate(
    { _id: "webPush" },
    { $setOnInsert: createVapidKeys() },
    { upsert: true, returnDocument: "after" },
  )
  if (!saved) throw new Error("Push keys are not available")
  return saved
}

export async function pushPublicKey(): Promise<string> {
  return (await vapidKeys()).publicKey
}

export async function savePushDevice(phone: string, { endpoint, p256dh, auth }: PushSubscriptionInput) {
  await (await devices()).updateOne(
    { _id: deviceId(endpoint) },
    { $set: { phone: normalizePhone(phone), endpoint, p256dh, auth, updatedAt: new Date() } },
    { upsert: true },
  )
}

export async function removePushDevice(phone: string, endpoint: string) {
  await (await devices()).deleteOne({ _id: deviceId(endpoint), phone: normalizePhone(phone) })
}

async function sendPush(phone: string, message: string) {
  const collection = await devices()
  const targets = await collection.find({ phone: normalizePhone(phone) }).sort({ updatedAt: -1 }).limit(MAX_DEVICES).toArray()
  if (targets.length === 0) return
  const keys = await vapidKeys()
  const payload = JSON.stringify({ title: "সেবা", body: message, url: "/inbox?tab=notifications" })

  await Promise.all(targets.map(async (device) => {
    try {
      const response = await fetch(device.endpoint, {
        method: "POST",
        headers: {
          Authorization: vapidAuthorization(device.endpoint, keys, SUBJECT),
          "Content-Encoding": "aes128gcm",
          "Content-Type": "application/octet-stream",
          TTL: "86400",
          Urgency: "high",
        },
        body: new Uint8Array(encryptPush(payload, device.p256dh, device.auth)),
        redirect: "error",
        signal: AbortSignal.timeout(8_000),
      })
      // The app was removed or notifications were turned off on that phone.
      if (response.status === 404 || response.status === 410) await collection.deleteOne({ _id: device._id })
      else if (!response.ok) console.error("[v0] Push was refused", response.status, (await response.text()).slice(0, 200))
    } catch (error) {
      console.error("[v0] Push failed", error)
    }
  }))
}

/** Sends after the response, so a slow push service never delays or fails a payment. */
export function pushAfterResponse(phone: string, message: string) {
  const send = () => sendPush(phone, message).catch((error) => console.error("[v0] Push failed", error))
  try {
    after(send)
  } catch {
    void send() // outside a request
  }
}
