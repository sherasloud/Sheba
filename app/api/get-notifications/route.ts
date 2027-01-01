import { NextRequest, NextResponse } from 'next/server'
import { notificationsCollection } from '@/lib/db/mongo-repositories'
import { isSessionFor, normalizePhone, tokenFromRequest } from '@/lib/auth/session'

export async function POST(request: NextRequest) {
  try {
    const { phone } = await request.json()

    if (typeof phone !== 'string' || !phone.trim()) {
      return NextResponse.json({ success: false, message: 'Phone required' }, { status: 400 })
    }

    const local = normalizePhone(phone)
    if (!isSessionFor(tokenFromRequest(request), local)) {
      return NextResponse.json({ success: false, message: 'PIN দিয়ে আবার লগইন করুন' }, { status: 401 })
    }
    const collection = await notificationsCollection()
    const sorted = await collection.find({ phonenumber: { $in: [local, `88${local}`, `+88${local}`] } }).sort({ createdAt: -1 }).limit(100).toArray()

    return NextResponse.json({
      success: true,
      notifications: sorted.map((notif) => ({
        id: notif.id,
        message: notif.message,
        type: notif.type,
        isRead: notif.isRead,
        createdAt: notif.createdAt,
      })),
      count: sorted.length,
    })
  } catch (error) {
    console.error('[v0] Error fetching notifications:', error)
    return NextResponse.json(
      { success: false, message: 'Failed to fetch notifications' },
      { status: 500 }
    )
  }
}
