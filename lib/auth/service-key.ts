import { createHash, timingSafeEqual } from "node:crypto"

// These were once written in this public repo, so they must never open anything again.
const LEAKED_KEYS = ["shusto_secure_key_2026", "sheba_secret_key_2026"]

const digest = (value: string) => createHash("sha256").update(value).digest()

/** A usable server-to-server key, or null when it is unset or publicly known. */
export function serviceKey(name: "SHUSTO_API_KEY" | "SHEBA_API_SECRET"): string | null {
  const value = process.env[name]?.trim()
  if (!value || LEAKED_KEYS.includes(value)) {
    console.error(`[v0] ${name} is not set to a private value in Vercel; the Shusto API stays closed`)
    return null
  }
  return value
}

/** True only when the caller sent the configured key. Without a configured key nobody gets in. */
export function hasServiceKey(name: "SHUSTO_API_KEY" | "SHEBA_API_SECRET", sent: string | null): boolean {
  const expected = serviceKey(name)
  return !!expected && !!sent && timingSafeEqual(digest(sent), digest(expected))
}
