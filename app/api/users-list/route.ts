import { type NextRequest, NextResponse } from 'next/server'
import { appUsersCollection, profilePhotosCollection, toJsonInteger } from '@/lib/db/mongo-repositories'
import { adminOnly } from '@/lib/auth/guards'
import { normalizePhone } from '@/lib/auth/session'

export async function GET(request: NextRequest) {
  const denied = adminOnly(request)
  if (denied) return denied

  try {
    const users = await (await appUsersCollection()).find({}).sort({ createdAt: -1 }).toArray()
    // Only when each photo was saved: the list reloads every few seconds, so the images load separately.
    const photos = await (await profilePhotosCollection()).find({}, { projection: { updatedAt: 1 } }).toArray()
    const photoVersions = new Map(photos.map((photo) => [photo._id, photo.updatedAt.getTime()]))
    const accounts = users.map((user) => ({
      id: user.id,
      phone: user.phoneNumber,
      name: user.fullName || 'Unknown',
      balance: toJsonInteger(user.balance),
      account_type: user.accountType || 'personal',
      photo_version: photoVersions.get(normalizePhone(user.phoneNumber)) ?? null,
      created_at: user.createdAt.toISOString(),
      // NID and face are verified in one step, which sets nidVerified on the account.
      is_nid_verified: user.nidVerified === true,
      face_verified: user.nidVerified === true,
    }))
    return NextResponse.json(accounts)
  } catch (error) {
    console.error('[v0] API: Error fetching users:', error)
    return NextResponse.json({ error: 'Failed to fetch users' }, { status: 500 })
  }
}
