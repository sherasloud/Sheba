import { type NextRequest, NextResponse } from 'next/server'
import { appUsersCollection, toJsonInteger } from '@/lib/db/mongo-repositories'
import { isSessionFor, normalizePhone, tokenFromRequest } from '@/lib/auth/session'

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

    // Balance and account details are only for the owner of a PIN session.
    // Anyone else gets just the name, which the PIN screen uses to check the account exists.
    const isOwner = isSessionFor(tokenFromRequest(request), normalizePhone(user.phoneNumber))
    if (!isOwner) {
      return NextResponse.json({ success: true, user: { fullName: user.fullName ?? null } }, { status: 200 })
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
        profilePic: user.profilePic ?? null,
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
