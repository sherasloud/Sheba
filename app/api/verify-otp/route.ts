import { NextRequest, NextResponse } from 'next/server'
import { verifyStoredOTP } from '@/lib/otp-store'
import { appUsersCollection, toJsonInteger } from '@/lib/db/mongo-repositories'

export async function POST(request: NextRequest) {
  try {
    const { phone, otp } = await request.json()

    if (typeof phone !== 'string' || !phone.trim() || (typeof otp !== 'string' && typeof otp !== 'number')) {
      return NextResponse.json({ success: false, message: 'Phone number and OTP are required' }, { status: 400 })
    }

    const normalizedPhone = phone.trim()
    // Test-only bypass: works on Preview/Development deployments only, never on production.
    // Set TEST_OTP and TEST_PHONES (comma separated) in Vercel's Preview scope, not Production.
    const testOtp = process.env.TEST_OTP
    const testPhones = (process.env.TEST_PHONES || '').split(',').map((v) => v.trim()).filter(Boolean)
    const isTestLogin =
      process.env.VERCEL_ENV !== 'production' &&
      !!testOtp &&
      testPhones.includes(normalizedPhone) &&
      String(otp) === testOtp

    if (!isTestLogin) {
      const result = await verifyStoredOTP(normalizedPhone, String(otp))
      if (!result.success) {
        return NextResponse.json({ success: false, message: result.message }, { status: 401 })
      }
    }

    let existingUser
    try {
      existingUser = await (await appUsersCollection()).findOne({ phoneNumber: normalizedPhone })
    } catch (dbError) {
      // Separate message so a database connection problem is visible, not a generic "Server error".
      console.error('[v0] OTP verification: database lookup failed:', (dbError as Error)?.name)
      return NextResponse.json({ success: false, message: 'Database connection failed' }, { status: 500 })
    }

    // Create session/auth token
    const authToken = Buffer.from(`${phone}:${Date.now()}`).toString("base64")

    // Set secure httpOnly cookie
    const response = NextResponse.json({
      success: true,
      message: "OTP verification successful",
      authToken,
      phone,
      verified: true,
      exists: !!existingUser, // Include user existence status
      user: existingUser ? {
        phoneNumber: existingUser.phoneNumber,
        fullName: existingUser.fullName,
        balance: toJsonInteger(existingUser.balance),
        accountType: existingUser.accountType,
      } : null,
    })

    response.cookies.set("authToken", authToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60, // 7 days
    })

    return response
  } catch (error) {
    console.error('[v0] OTP verification error:', error)
    return NextResponse.json({ success: false, message: 'Server error' }, { status: 500 })
  }
}
