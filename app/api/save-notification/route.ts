import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { notificationsCollection } from '@/lib/db/mongo-repositories'

export async function POST(request: NextRequest) {
  try {
    const { recipientPhone, senderName, amount, type, senderPhone } = await request.json()

    if (typeof recipientPhone !== 'string' || !recipientPhone.trim()) {
      return NextResponse.json({ success: false, message: 'Recipient phone required' }, { status: 400 })
    }

    const safeAmount = Number(amount)
    if (!Number.isSafeInteger(safeAmount) || safeAmount < 0) {
      return NextResponse.json({ success: false, message: 'Invalid amount' }, { status: 400 })
    }
    const notificationType = ['transfer', 'cashout', 'payment'].includes(type) ? type : 'transaction'
    const safeSenderName = typeof senderName === 'string' ? senderName.slice(0, 100) : 'User'
    const notificationMessage = (() => {
      switch (notificationType) {
        case 'transfer':
          return `${safeSenderName} আপনাকে ৳${safeAmount} পাঠিয়েছে`
        case 'cashout':
          return `৳${safeAmount} ক্যাশআউট সফল হয়েছে`
        case 'payment':
          return `${safeSenderName} আপনার কাছ থেকে ৳${safeAmount} পেমেন্ট নিয়েছে`
        default:
          return 'নতুন লেনদেন'
      }
    })()

    const id = `notif_${randomUUID()}`
    await (await notificationsCollection()).insertOne({
      _id: id,
      id,
      phonenumber: recipientPhone.trim(),
      message: notificationMessage,
      type: notificationType,
      isRead: false,
      createdAt: new Date(),
    })

    return NextResponse.json({ success: true, message: 'Notification saved' })
  } catch (error) {
    console.error('[v0] Error saving notification:', error)
    return NextResponse.json({ success: false, message: 'Failed to save notification' }, { status: 500 })
  }
}
