import { NextResponse } from "next/server"

// Retired: this route changed account data without verifying the caller or the payment.
export async function POST() {
  return NextResponse.json({ success: false, message: "This service is no longer available" }, { status: 410 })
}
