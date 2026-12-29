import crypto from "node:crypto"

// Short-lived, server-signed proof that a phone number passed the NID + selfie check.
// Account creation accepts only a valid proof, so the browser cannot claim verification by itself.
const TTL_MS = 30 * 60 * 1000

function secret(): string {
  const value = process.env.KYC_PROOF_SECRET
  if (!value) throw new Error("KYC_PROOF_SECRET is not set")
  return value
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", secret()).update(payload).digest("hex")
}

export function createKycProof(phone: string): string {
  const payload = `${phone}.${Date.now() + TTL_MS}`
  return `${payload}.${sign(payload)}`
}

export function verifyKycProof(proof: unknown, phone: string): boolean {
  if (typeof proof !== "string") return false
  const parts = proof.split(".")
  if (parts.length !== 3) return false
  const [proofPhone, expiresAt, signature] = parts
  if (proofPhone !== phone) return false
  const expiry = Number(expiresAt)
  if (!Number.isFinite(expiry) || Date.now() > expiry) return false
  const expected = Buffer.from(sign(`${proofPhone}.${expiresAt}`))
  const given = Buffer.from(signature)
  return given.length === expected.length && crypto.timingSafeEqual(given, expected)
}
