import { NextResponse } from "next/server"
import { ADMIN_PIN_REQUIRED, adminFromRequest } from "@/lib/auth/admin"
import { normalizePhone, readSession, tokenFromRequest } from "@/lib/auth/session"

// Each guard returns the refusal to send, or null when the caller may go on:
//   const denied = ownerOnly(request, phone)
//   if (denied) return denied
type Caller = Parameters<typeof tokenFromRequest>[0]

const refuse = (message: string) => NextResponse.json({ success: false, message, error: message }, { status: 401 })
const PIN_REQUIRED = "PIN দিয়ে আবার লগইন করুন"

export function signedInOnly(request: Caller) {
  return readSession(tokenFromRequest(request)) ? null : refuse(PIN_REQUIRED)
}

/** Only the person this phone number belongs to. The phone sent by the browser is never proof by itself. */
export function ownerOnly(request: Caller, phone: unknown) {
  const session = readSession(tokenFromRequest(request))
  return session && typeof phone === "string" && session.phone === normalizePhone(phone) ? null : refuse(PIN_REQUIRED)
}

export function adminOnly(request: Caller) {
  return adminFromRequest(request) ? null : refuse(ADMIN_PIN_REQUIRED)
}

export function ownerOrAdminOnly(request: Caller, phone: unknown) {
  return adminFromRequest(request) ? null : ownerOnly(request, phone)
}
