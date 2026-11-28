import { NextResponse } from 'next/server'
import { appUsersCollection, toJsonInteger } from '@/lib/db/mongo-repositories'

export async function GET() {
  try {
    const users = await (await appUsersCollection()).find({}).sort({ createdAt: -1 }).toArray()
    const accounts = users.map((user) => ({
      id: user.id,
      phone: user.phoneNumber,
      name: user.fullName || 'Unknown',
      balance: toJsonInteger(user.balance),
      account_type: user.accountType || 'personal',
      created_at: user.createdAt.toISOString(),
    }))
    return NextResponse.json(accounts)
  } catch (error) {
    console.error('[v0] API: Error fetching users:', error)
    return NextResponse.json({ error: 'Failed to fetch users' }, { status: 500 })
  }
}
