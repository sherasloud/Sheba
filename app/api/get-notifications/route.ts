import { NextRequest, NextResponse } from 'next/server'
import { notificationsCollection } from '@/lib/db/mongo-repositories'

export async function POST(request: NextRequest) {
  try {
    const { phone } = await request.json()

    if (typeof phone !== 'string' || !phone.trim()) {
      return NextResponse.json({ success: false, message: 'Phone required' }, { status: 400 })
    }

    const trimmedPhone = phone.trim()
    const collection = await notificationsCollection()
    const sorted = await collection.find({ phonenumber: trimmedPhone }).sort({ createdAt: -1 }).toArray()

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
