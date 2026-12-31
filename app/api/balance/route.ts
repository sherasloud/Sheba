import { type NextRequest, NextResponse } from "next/server"
import { updateUserBalance } from "@/lib/api/supabase-balance-service"
import { appUsersCollection, toJsonInteger } from "@/lib/db/mongo-repositories"
import { isSessionFor, normalizePhone, tokenFromRequest } from "@/lib/auth/session"

export async function GET(request: NextRequest) {
  try {
    const phoneNumber = request.nextUrl.searchParams.get("phone")

    if (!phoneNumber) {
      return NextResponse.json({ error: "Phone number is required" }, { status: 400 })
    }
    if (!isSessionFor(tokenFromRequest(request), phoneNumber)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    // The real wallet balance, the same one Home and Send Money use.
    const phone = normalizePhone(phoneNumber)
    const user = await (await appUsersCollection()).findOne({ phoneNumber: { $in: [phone, `88${phone}`, `+88${phone}`] } })
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 })
    return NextResponse.json({ balance: toJsonInteger(user.balance), timestamp: Date.now() })
  } catch (error) {
    console.error("[v0] BALANCE API GET Error:", error)
    return NextResponse.json({ error: "Failed to get balance" }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const { phoneNumber, balance } = await request.json()

    if (!phoneNumber || balance === undefined) {
      return NextResponse.json({ error: "Phone number and balance are required" }, { status: 400 })
    }
    if (!isSessionFor(tokenFromRequest(request), String(phoneNumber))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const success = await updateUserBalance(phoneNumber, balance)

    if (!success) {
      return NextResponse.json({ error: "Failed to update balance" }, { status: 500 })
    }

    return NextResponse.json({ success: true, timestamp: Date.now() })
  } catch (error) {
    console.error("[v0] BALANCE API POST Error:", error)
    return NextResponse.json({ error: "Failed to update balance" }, { status: 500 })
  }
}
