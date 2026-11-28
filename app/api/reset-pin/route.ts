import { NextRequest, NextResponse } from 'next/server'
import { appUsersCollection } from '@/lib/db/mongo-repositories'

export async function POST(request: NextRequest) {
  try {
    const { accountId, phone, nidNumber, pin } = await request.json()
    const normalizedPhone = String(phone || '').replace(/\D/g, '')
    const normalizedNid = String(nidNumber || '').replace(/\D/g, '')
    const normalizedPin = String(pin || '')
    if (typeof accountId !== 'string' || !/^01\d{9}$/.test(normalizedPhone) || !/^\d{10,17}$/.test(normalizedNid) || !/^\d{6}$/.test(normalizedPin)) {
      return NextResponse.json({ success: false }, { status: 400 })
    }

    const result = await (await appUsersCollection()).updateOne(
      {
        id: accountId,
        phoneNumber: normalizedPhone,
        nidNumber: normalizedNid,
        nidVerified: true,
      },
      { $set: { pin: normalizedPin, updatedAt: new Date() } },
    )
    if (result.matchedCount !== 1) return NextResponse.json({ success: false }, { status: 404 })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('[v0] PIN reset failed:', error)
    return NextResponse.json({ success: false }, { status: 500 })
  }
}
