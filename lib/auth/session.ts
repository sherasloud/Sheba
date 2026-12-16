import { createHmac, timingSafeEqual } from "crypto"

// Server-issued PIN session. The browser only holds an httpOnly, signed cookie;
// it cannot be created or changed from client-side JavaScript.
export const SESSION_COOKIE = "sheba_session"
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

/** Canonical local format: 01XXXXXXXXX (accepts +880, 880, or a bare 1XXXXXXXXX). */
export function normalizePhone(input: string): string {
  let digits = String(input).replace(/\D/g, "")
  if (digits.startsWith("880")) digits = digits.slice(3)
  if (digits.length === 10 && digits.startsWith("1")) digits = `0${digits}`
  return digits
}

function getSecret(): string {
  const secret = process.env.SESSION_SECRET
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET is missing or shorter than 32 characters")
  }
  return secret
}

function sign(payload: string): string {
  return createHmac("sha256", getSecret()).update(payload).digest("base64url")
}

export function createSessionToken(phone: string): string {
  const payload = Buffer.from(
    JSON.stringify({ p: normalizePhone(phone), e: Date.now() + MAX_AGE_MS }),
  ).toString("base64url")
  return `${payload}.${sign(payload)}`
}

export function readSession(token: string | undefined): { phone: string } | null {
  if (!token) return null
  const [payload, signature] = token.split(".")
  if (!payload || !signature) return null

  let expected: string
  try {
    expected = sign(payload)
  } catch {
    return null
  }

  const given = Buffer.from(signature)
  const want = Buffer.from(expected)
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { p?: unknown; e?: unknown }
    if (typeof data.p !== "string" || typeof data.e !== "number" || data.e < Date.now()) return null
    return { phone: data.p }
  } catch {
    return null
  }
}

type RequestLike = {
  headers: { get(name: string): string | null }
  cookies: { get(name: string): { value: string } | undefined }
}

/** Web sends the httpOnly cookie; the Expo app sends "Authorization: Bearer <token>". */
export function tokenFromRequest(request: RequestLike): string | undefined {
  const auth = request.headers.get("authorization")
  if (auth && auth.startsWith("Bearer ")) return auth.slice(7).trim()
  return request.cookies.get(SESSION_COOKIE)?.value
}

export function isSessionFor(token: string | undefined, phone: string): boolean {
  const session = readSession(token)
  return session !== null && session.phone === normalizePhone(phone)
}

// No maxAge: the cookie is dropped when the browser closes, matching the old PIN behaviour.
export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
}
