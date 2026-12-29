import { NextRequest, NextResponse } from "next/server"
import { diditPostForm, validImage } from "@/lib/kyc/didit"
import { isSessionFor, normalizePhone, tokenFromRequest } from "@/lib/auth/session"
import { appUsersCollection } from "@/lib/db/mongo-repositories"
import { db } from "@/lib/db"
import { appUsers } from "@/lib/db/schema"
import { eq } from "drizzle-orm"

export const runtime = "nodejs"

// Checks that the selfie is a live person (passive liveness) and, when a reference
// portrait is supplied, that it matches that portrait (face match). Images are not stored.
export async function POST(request: NextRequest) {
  const incoming = await request.formData().catch(() => null)
  const selfie = incoming?.get("selfie") ?? null
  const reference = incoming?.get("reference") ?? null
  const phoneRaw = String(incoming?.get("phone") ?? "")
  if (!phoneRaw || !isSessionFor(tokenFromRequest(request), phoneRaw)) {
    return NextResponse.json({ error: "আবার লগইন করুন।" }, { status: 401 })
  }
  const phone = normalizePhone(phoneRaw)
  if (!validImage(selfie)) {
    return NextResponse.json({ error: "সেলফির ছবি দিন।" }, { status: 400 })
  }

  const livenessForm = new FormData()
  livenessForm.append("user_image", selfie)
  const liveness = await diditPostForm("/passive-liveness/", livenessForm)
  if (liveness.status === 503) return NextResponse.json({ error: "পরিচয় যাচাই এখনো চালু হয়নি।" }, { status: 503 })
  if (!liveness.ok) return NextResponse.json({ error: "সেলফি যাচাই করা যায়নি।" }, { status: 502 })

  const livenessBlock = (liveness.data.liveness ?? {}) as Record<string, unknown>
  const livenessStatus = String(livenessBlock.status ?? "").toLowerCase()

  let faceMatch: { status: string; score: number | null } | null = null
  if (validImage(reference)) {
    const faceForm = new FormData()
    faceForm.append("user_image", selfie)
    faceForm.append("ref_image", reference)
    const match = await diditPostForm("/face-match/", faceForm)
    if (match.ok) {
      const score = typeof match.data.score === "number" ? match.data.score : null
      faceMatch = { status: String(match.data.status ?? "").toLowerCase(), score }
    } else {
      return NextResponse.json({ error: "মুখ মেলানো যায়নি, আবার চেষ্টা করুন।" }, { status: 502 })
    }
  }

  const passed = livenessStatus === "passed" || livenessStatus === "approved" ? (faceMatch ? faceMatch.status === "approved" || faceMatch.status === "passed" : true) : false

  if (passed) {
    // Record verification so transfers and cashout are unlocked (see requireNidVerified).
    const users = await appUsersCollection()
    await users.updateOne({ phoneNumber: phone }, { $set: { nidVerified: true, updatedAt: new Date() } })
    await db.update(appUsers).set({ nidVerified: true, updatedAt: new Date() }).where(eq(appUsers.phoneNumber, phone))
  }

  return NextResponse.json({
    liveness: { status: livenessStatus },
    faceMatch,
    passed,
  })
}
