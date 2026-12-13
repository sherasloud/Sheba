import { NextRequest, NextResponse } from 'next/server'
import { verifyStoredOTP } from '@/lib/otp-store'
import { appUsersCollection, toJsonInteger } from '@/lib/db/mongo-repositories'

export async function POST(request: NextRequest) {
  try {
    const { phone, otp } = await request.json()

    if (
      typeof phone !== 'string' ||
      !phone.trim() ||
      (typeof otp !== 'string' && typeof otp !== 'number') ||
      !/^\d{6}$/.test(String(otp))
    ) {
      return NextResponse.json(
        { success: false, message: 'Phone number and a six-digit OTP are required' },
        { status: 400 },
      )
    }
    }

    const normalizedPhone = phone.trim()
    const result = await verifyStoredOTP(normalizedPhone, String(otp))
    if (!result.success) {
      return NextResponse.json({ success: false, message: result.message }, { status: 401 })
    }

    const existingUser = await (await appUsersCollection()).findOne({ phoneNumber: normalizedPhone })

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
