import { NextResponse } from "next/server"

// Retired: wallets are credited only by verified payments and transfers, never by hand.
export async function POST() {
  return NextResponse.json({ success: false, message: "This service is no longer available" }, { status: 410 })
}
