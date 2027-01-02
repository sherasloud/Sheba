import { type NextRequest } from 'next/server'
import { appUsersCollection, toJsonInteger } from '@/lib/db/mongo-repositories'
import { adminOnly } from '@/lib/auth/guards'

export async function POST(request: NextRequest) {
  const denied = adminOnly(request)
  if (denied) return denied

  try {
    const users = await (await appUsersCollection()).find({}).sort({ createdAt: -1 }).toArray()

    return Response.json({
      success: true,
      users: users.map((user) => ({
        id: user.id,
        phoneNumber: user.phoneNumber,
        fullName: user.fullName || 'Unknown User',
        balance: toJsonInteger(user.balance),
        accountType: user.accountType || 'personal',
        isVerified: user.nidVerified === true || user.diditVerified === true,
        createdAt: user.createdAt,
      })),
      count: users.length,
    })
  } catch (error) {
    console.error('[v0] Error fetching users:', error)
    return Response.json(
      { success: false, error: 'Failed to fetch users' },
      { status: 500 }
    )
  }
}
