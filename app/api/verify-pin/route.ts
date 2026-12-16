import { NextRequest, NextResponse } from 'next/server'
import { appUsersCollection, toJsonInteger } from '@/lib/db/mongo-repositories'
import { createSessionToken, normalizePhone, SESSION_COOKIE, sessionCookieOptions } from '@/lib/auth/session'

export async function POST(request: NextRequest) {
  try {
    const { phone, pin } = await request.json()
    if (typeof phone !== 'string' || !phone.trim() || (typeof pin !== 'string' && typeof pin !== 'number')) {
      return NextResponse.json({ success: false, message: 'Phone and PIN required' }, { status: 400 })
    }

    const rawPhone = phone.trim().replace(/\D/g, '')
    const trimmedPhone = rawPhone.startsWith('880') ? `0${rawPhone.slice(3)}` : rawPhone
    const internationalPhone = trimmedPhone.startsWith('0') ? `88${trimmedPhone}` : trimmedPhone
    const users = await appUsersCollection()
    const user = await users.findOne({ phoneNumber: { $in: [trimmedPhone, internationalPhone] } })

    if (!user) {
      return NextResponse.json({
        success: false,
        message: 'প্রেরকের অ্যাকাউন্ট পাওয়া যাই নি',
        verified: false,
      }, { status: 404 })
    }

    if (user.pin !== String(pin)) {
      return NextResponse.json({
        success: false,
        message: 'ভুল পিন। আবার চেষ্টা করুন।',
        verified: false,
      }, { status: 401 })
    }

    // Only a correct PIN gets a session. If the secret is not configured this throws,
    // and the request fails instead of returning a success without a session.
    const token = createSessionToken(normalizePhone(user.phoneNumber))

    // Native app opts in with this header and stores the token in SecureStore.
    // Web never sends it, so the httpOnly cookie is its only copy.
    const isNative = request.headers.get('x-sheba-client') === 'native'

    const response = NextResponse.json({
      success: true,
      verified: true,
      message: 'PIN verified successfully',
      ...(isNative ? { sessionToken: token } : {}),
      user: {
        phoneNumber: user.phoneNumber,
        fullName: user.fullName,
        balance: toJsonInteger(user.balance),
        accountType: user.accountType,
      },
    }, { status: 200 })
    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions)
    return response
  } catch (error) {
    console.error('[v0] Error verifying PIN:', error)
    return NextResponse.json({ success: false, message: 'Error verifying PIN' }, { status: 500 })
  }
}
