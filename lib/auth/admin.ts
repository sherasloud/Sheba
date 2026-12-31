import { isAdminPhone } from '@/lib/account-manager'
import { readSession, tokenFromRequest } from '@/lib/auth/session'

export const ADMIN_PIN_REQUIRED = 'অ্যাডমিন PIN দিয়ে আবার লগইন করুন'

/** The signed-in admin's phone, or null. Never trust an adminPhone sent in the request body. */
export function adminFromRequest(request: Parameters<typeof tokenFromRequest>[0]): string | null {
  const session = readSession(tokenFromRequest(request))
  return session && isAdminPhone(session.phone) ? session.phone : null
}
