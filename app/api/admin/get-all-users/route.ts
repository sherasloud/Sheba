import { isAdminPhone } from '@/lib/account-manager'
import { appUsersCollection, toJsonInteger } from '@/lib/db/mongo-repositories'

export async function POST(request: Request) {
  try {
    const { adminPhone } = await request.json()

    // Verify admin
    if (!adminPhone || !isAdminPhone(adminPhone)) {
      return Response.json(
        { success: false, error: 'Unauthorized - admin access required' },
        { status: 403 }
      )
    }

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
