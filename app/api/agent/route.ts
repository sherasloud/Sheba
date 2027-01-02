import { type NextRequest, NextResponse } from "next/server"
import { signedInOnly } from "@/lib/auth/guards"
import { normalizePhone } from "@/lib/auth/session"
import { appUsersCollection } from "@/lib/db/mongo-repositories"

/** Is this number a State (cashout) agent? Gives the name only, and only for agents. */
export async function GET(request: NextRequest) {
  const denied = signedInOnly(request)
  if (denied) return denied

  const phone = normalizePhone(request.nextUrl.searchParams.get("phone") ?? "")
  if (!/^01\d{9}$/.test(phone)) return NextResponse.json({ success: false }, { status: 400 })
  try {
    const user = await (await appUsersCollection()).findOne({ phoneNumber: { $in: [phone, `88${phone}`, `+88${phone}`] } })
    const isAgent = user?.accountType?.toLowerCase() === "state"
    return NextResponse.json({ success: true, isAgent, name: isAgent ? user.fullName : null }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    console.error("[v0] Agent lookup failed:", error)
    return NextResponse.json({ success: false }, { status: 500 })
  }
}
