import { type NextRequest, NextResponse } from "next/server"
import { notificationsCollection } from "@/lib/db/mongo-repositories"
import { readSession, tokenFromRequest } from "@/lib/auth/session"

/** The signed-in user's own unread notifications, in any stored phone format. */
function unreadFilter(request: NextRequest) {
  const session = readSession(tokenFromRequest(request))
  if (!session) return null
  const { phone } = session
  return { phonenumber: { $in: [phone, `88${phone}`, `+88${phone}`] }, isRead: { $ne: true } }
}

const pinRequired = () => NextResponse.json({ success: false, message: "PIN দিয়ে আবার লগইন করুন" }, { status: 401 })

/** Unread count for the bell on Home. */
export async function GET(request: NextRequest) {
  const filter = unreadFilter(request)
  if (!filter) return pinRequired()
  try {
    const unread = await (await notificationsCollection()).countDocuments(filter, { limit: 100 })
    return NextResponse.json({ success: true, unread }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    console.error("[v0] Error counting notifications:", error)
    return NextResponse.json({ success: false }, { status: 500 })
  }
}

/** Marks everything as read, called when the user opens the Notifications tab. */
export async function POST(request: NextRequest) {
  const filter = unreadFilter(request)
  if (!filter) return pinRequired()
  try {
    await (await notificationsCollection()).updateMany(filter, { $set: { isRead: true } })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("[v0] Error marking notifications as read:", error)
    return NextResponse.json({ success: false }, { status: 500 })
  }
}
