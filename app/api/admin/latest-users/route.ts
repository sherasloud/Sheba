import { type NextRequest, NextResponse } from 'next/server'
import { appUsersCollection, toJsonInteger } from '@/lib/db/mongo-repositories'
import { adminOnly } from '@/lib/auth/guards'

export async function GET(request: NextRequest) {
  const denied = adminOnly(request)
  if (denied) return denied

  try {
    const users = await (await appUsersCollection())
      .find({}, { projection: { id: 1, phoneNumber: 1, fullName: 1, accountType: 1, createdAt: 1, balance: 1 } })
      .sort({ createdAt: -1 })
      .limit(10)
      .toArray()

    return NextResponse.json({
      success: true,
      users: users.map(u => ({
        id: u.id,
        phoneNumber: u.phoneNumber,
        fullName: u.fullName,
        accountType: u.accountType,
        createdAt: u.createdAt,
        balance: toJsonInteger(u.balance),
      })),
    })
  } catch (error) {
    console.error('[v0] Error fetching latest users:', error)
    return NextResponse.json(
      { success: false, error: 'Failed to fetch users' },
      { status: 500 }
    )
  }
}
