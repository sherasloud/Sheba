import { NextRequest, NextResponse } from 'next/server'
import { appUsersCollection } from '@/lib/db/mongo-repositories'
import { verifyPinProof } from '@/lib/kyc/proof'

// PIN reset is allowed only with a pinProof issued after a valid OTP to the account's own phone.
export async function POST(request: NextRequest) {
  try {
    const { phone, pinProof, pin } = await request.json()
    const normalizedPhone = String(phone || '').replace(/\D/g, '')
    const normalizedPin = String(pin || '')
    if (!/^01\d{9}$/.test(normalizedPhone) || !/^\d{6}$/.test(normalizedPin)) {
      return NextResponse.json({ success: false }, { status: 400 })
    }
    if (!verifyPinProof(pinProof, normalizedPhone)) {
      return NextResponse.json({ success: false, message: 'OTP যাচাই সম্পন্ন করুন' }, { status: 403 })
    }

    const result = await (await appUsersCollection()).updateOne(
      { phoneNumber: normalizedPhone, nidVerified: true },
      { $set: { pin: normalizedPin, updatedAt: new Date() } },
    )
    if (result.matchedCount !== 1) return NextResponse.json({ success: false }, { status: 404 })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('[v0] PIN reset failed:', error)
    return NextResponse.json({ success: false }, { status: 500 })
  }
}
