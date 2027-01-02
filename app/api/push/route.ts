import { type NextRequest, NextResponse } from "next/server"
import { readSession, tokenFromRequest } from "@/lib/auth/session"
import { isPushSubscription, pushPublicKey, removePushDevice, savePushDevice } from "@/lib/push"

const pinRequired = () => NextResponse.json({ success: false, message: "PIN দিয়ে আবার লগইন করুন" }, { status: 401 })

/** The key a phone needs before it can subscribe. */
export async function GET(request: NextRequest) {
  if (!readSession(tokenFromRequest(request))) return pinRequired()
  try {
    return NextResponse.json({ success: true, publicKey: await pushPublicKey() }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    console.error("[v0] Push key failed:", error)
    return NextResponse.json({ success: false }, { status: 500 })
  }
}

/** Turns notifications on for the signed-in user's phone. */
export async function POST(request: NextRequest) {
  const session = readSession(tokenFromRequest(request))
  if (!session) return pinRequired()
  const body = await request.json().catch(() => null)
  if (!isPushSubscription(body)) return NextResponse.json({ success: false }, { status: 400 })
  try {
    await savePushDevice(session.phone, body)
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("[v0] Saving push device failed:", error)
    return NextResponse.json({ success: false }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const session = readSession(tokenFromRequest(request))
  if (!session) return pinRequired()
  const body = await request.json().catch(() => null)
  if (typeof body?.endpoint !== "string") return NextResponse.json({ success: false }, { status: 400 })
  try {
    await removePushDevice(session.phone, body.endpoint)
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("[v0] Removing push device failed:", error)
    return NextResponse.json({ success: false }, { status: 500 })
  }
}
