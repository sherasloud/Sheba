import crypto from "node:crypto"

// Short-lived, server-signed proof that a phone number passed the NID + selfie check.
// Account creation accepts only a valid proof, so the browser cannot claim verification by itself.
const TTL_MS = 30 * 60 * 1000

function secret(): string {
  const value = process.env.KYC_PROOF_SECRET
  if (!value) throw new Error("KYC_PROOF_SECRET is not set")
  return value
}

// purpose keeps an NID proof from being used as a full KYC proof, and vice versa.
type Purpose = "nid" | "kyc" | "pin"

function sign(purpose: Purpose, payload: string): string {
  return crypto.createHmac("sha256", secret()).update(`${purpose}|${payload}`).digest("hex")
}

function createProof(purpose: Purpose, phone: string): string {
  const payload = `${phone}.${Date.now() + TTL_MS}`
  return `${payload}.${sign(purpose, payload)}`
}

function verifyProof(purpose: Purpose, proof: unknown, phone: string): boolean {
  if (typeof proof !== "string") return false
  const parts = proof.split(".")
  if (parts.length !== 3) return false
  const [proofPhone, expiresAt, signature] = parts
  if (proofPhone !== phone) return false
  const expiry = Number(expiresAt)
  if (!Number.isFinite(expiry) || Date.now() > expiry) return false
  const expected = Buffer.from(sign(purpose, `${proofPhone}.${expiresAt}`))
  const given = Buffer.from(signature)
  return given.length === expected.length && crypto.timingSafeEqual(given, expected)
}

// Issued only when the NID scan is approved by the identity provider. It carries the NID number
// read from the card, so the selfie step can store it on the account.
export function createNidProof(phone: string, nidNumber: string): string {
  const payload = `${phone}.${nidNumber}.${Date.now() + TTL_MS}`
  return `${payload}.${sign("nid", payload)}`
}
export function verifyNidProof(proof: unknown, phone: string): string | null {
  if (typeof proof !== "string") return null
  const parts = proof.split(".")
  if (parts.length !== 4) return null
  const [proofPhone, nidNumber, expiresAt, signature] = parts
  if (proofPhone !== phone || !/^\d{10,17}$/.test(nidNumber)) return null
  const expiry = Number(expiresAt)
  if (!Number.isFinite(expiry) || Date.now() > expiry) return null
  const expected = Buffer.from(sign("nid", `${proofPhone}.${nidNumber}.${expiresAt}`))
  const given = Buffer.from(signature)
  return given.length === expected.length && crypto.timingSafeEqual(given, expected) ? nidNumber : null
}
// Issued only when NID and selfie both pass.
export const createKycProof = (phone: string) => createProof("kyc", phone)
export const verifyKycProof = (proof: unknown, phone: string) => verifyProof("kyc", proof, phone)
// Issued only after a valid OTP sent to the account's own phone (PIN reset).
export const createPinProof = (phone: string) => createProof("pin", phone)
export const verifyPinProof = (proof: unknown, phone: string) => verifyProof("pin", proof, phone)
