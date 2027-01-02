import { type NextRequest } from 'next/server'
import { appUsersCollection, toJsonInteger } from '@/lib/db/mongo-repositories'
import { ownerOnly } from '@/lib/auth/guards'

export async function POST(request: NextRequest) {
  try {
    const { phone } = await request.json()

    if (typeof phone !== 'string' || !phone.trim()) {
      return Response.json({ error: 'Phone number required' }, { status: 400 })
    }

    const denied = ownerOnly(request, phone)
    if (denied) return denied

    const users = await appUsersCollection()
    const user = await users.findOne({ phoneNumber: phone.trim() })

    if (!user) {
      return Response.json({ fullName: 'User', balance: 0 }, { status: 200 })
    }

    return Response.json({
      fullName: user.fullName || 'User',
      balance: toJsonInteger(user.balance),
    }, { status: 200 })
  } catch (error) {
    console.error('[v0] Error fetching user data:', error)
    return Response.json({ fullName: 'User', balance: 0 }, { status: 200 })
  }
}
