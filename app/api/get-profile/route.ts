import { NextRequest, NextResponse } from 'next/server'
import { appUsersCollection, toJsonInteger } from '@/lib/db/mongo-repositories'
import { ownerOnly } from '@/lib/auth/guards'

export async function POST(request: NextRequest) {
  try {
    const { phone: inputPhone } = await request.json()
    if (typeof inputPhone !== 'string' || !inputPhone.trim()) {
      return NextResponse.json({ success: false, error: 'Phone number required' }, { status: 400 })
    }

    const denied = ownerOnly(request, inputPhone)
    if (denied) return denied

    const original = inputPhone.trim()
    const phonesToTry = [...new Set([
      original,
      original.replace(/^0/, '88'),
      original.replace(/^88/, '0'),
      `+88${original.replace(/^0/, '')}`,
      `+88${original.replace(/^88/, '')}`,
    ].filter((phone) => phone.length >= 10))]
    const users = await appUsersCollection()
    const user = await users.findOne({ phoneNumber: { $in: phonesToTry } })

    if (!user) {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
    }

    return NextResponse.json({
      success: true,
      user: {
        id: user.id,
        phoneNumber: user.phoneNumber,
        fullName: user.fullName,
        balance: toJsonInteger(user.balance),
        accountType: user.accountType,
        account_type: user.accountType,
        isNIDVerified: user.nidVerified,
        faceVerified: user.diditVerified,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
    })
  } catch (error) {
    console.error('[v0] GET-PROFILE: Error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
