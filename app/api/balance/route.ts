import { type NextRequest, NextResponse } from "next/server"
import { getUserBalance as getSupabaseBalance, updateUserBalance } from "@/lib/api/supabase-balance-service"
import { isSessionFor, SESSION_COOKIE } from "@/lib/auth/session"

export async function GET(request: NextRequest) {
  try {
    const phoneNumber = request.nextUrl.searchParams.get("phone")

    if (!phoneNumber) {
      return NextResponse.json({ error: "Phone number is required" }, { status: 400 })
    }
    if (!isSessionFor(request.cookies.get(SESSION_COOKIE)?.value, phoneNumber)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const balance = await getSupabaseBalance(phoneNumber)
    return NextResponse.json({ balance, timestamp: Date.now() })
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
    if (!isSessionFor(request.cookies.get(SESSION_COOKIE)?.value, String(phoneNumber))) {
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
