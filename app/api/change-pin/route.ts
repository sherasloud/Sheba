import { type NextRequest, NextResponse } from "next/server"
import { readSession, tokenFromRequest } from "@/lib/auth/session"
import { appUsersCollection } from "@/lib/db/mongo-repositories"

type Reason = "login" | "format" | "same" | "weak" | "wrong" | "server"
const fail = (reason: Reason, status: number) => NextResponse.json({ success: false, reason }, { status })

const PIN = /^\d{6}$/
const isWeak = (pin: string) => /^(\d)\1+$/.test(pin) || pin === "123456" || pin === "654321"

/** The signed-in user changes their own PIN by entering the current one. */
export async function POST(request: NextRequest) {
  const session = readSession(tokenFromRequest(request))
  if (!session) return fail("login", 401)

  const body = await request.json().catch(() => null)
  const currentPin = body?.currentPin
  const newPin = body?.newPin
  if (typeof currentPin !== "string" || typeof newPin !== "string" || !currentPin || !PIN.test(newPin)) return fail("format", 400)
  if (currentPin === newPin) return fail("same", 400)
  if (isWeak(newPin)) return fail("weak", 400)

  try {
    const { phone } = session
    // Matching the current PIN in the update itself means it changes only if that PIN is still right.
    const result = await (await appUsersCollection()).updateOne(
      { phoneNumber: { $in: [phone, `88${phone}`, `+88${phone}`] }, pin: currentPin },
      { $set: { pin: newPin, updatedAt: new Date() } },
    )
    return result.matchedCount === 1 ? NextResponse.json({ success: true }) : fail("wrong", 403)
  } catch (error) {
    console.error("[v0] PIN change failed:", error)
    return fail("server", 500)
  }
}
