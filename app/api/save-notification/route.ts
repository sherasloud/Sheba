import { NextResponse } from "next/server"

// Retired: anyone could send a fake "you received money" notice. Real notices are written by the server with the transfer.
export async function POST() {
  return NextResponse.json({ success: false, message: "This service is no longer available" }, { status: 410 })
}
