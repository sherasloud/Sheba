import { type NextRequest, NextResponse } from "next/server"
import { readSession, SESSION_COOKIE } from "@/lib/auth/session"

export async function GET(request: NextRequest) {
  const session = readSession(request.cookies.get(SESSION_COOKIE)?.value)
  if (!session) {
    return NextResponse.json({ authenticated: false }, { status: 401, headers: { "Cache-Control": "no-store" } })
  }
  return NextResponse.json({ authenticated: true, phone: session.phone }, { headers: { "Cache-Control": "no-store" } })
}
