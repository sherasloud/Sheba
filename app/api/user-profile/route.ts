import { NextRequest, NextResponse } from 'next/server'
import { appUsersCollection, toJsonInteger } from '@/lib/db/mongo-repositories'

export async function POST(request: NextRequest) {
  try {
    const { phone } = await request.json()
    if (typeof phone !== 'string' || !phone.trim()) {
      return NextResponse.json({ success: false, error: 'Phone number required' }, { status: 400 })
    }

    const original = phone.trim()
    const phonesToTry = [...new Set([
      original,
      original.replace(/^0/, '88'),
      original.replace(/^88/, '0'),
    ].filter((candidate) => candidate.length >= 10))]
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
        createdAt: user.createdAt,
      },
    }, { status: 200 })
  } catch (error) {
    console.error('[v0] Error fetching user profile:', error)
    return NextResponse.json({
      success: false,
      error: 'Database connection error',
      user: null,
    }, { status: 500 })
  }
}
