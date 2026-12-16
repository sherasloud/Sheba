import { type NextRequest, NextResponse } from "next/server"
import { readSession, tokenFromRequest } from "@/lib/auth/session"

export async function GET(request: NextRequest) {
  const session = readSession(tokenFromRequest(request))
  if (!session) {
    return NextResponse.json({ authenticated: false }, { status: 401, headers: { "Cache-Control": "no-store" } })
  }
  return NextResponse.json({ authenticated: true, phone: session.phone }, { headers: { "Cache-Control": "no-store" } })
}
