import { NextRequest, NextResponse } from "next/server"
import { diditPostForm, validImage } from "@/lib/kyc/didit"
import { isSessionFor, normalizePhone, tokenFromRequest } from "@/lib/auth/session"
import { appUsersCollection } from "@/lib/db/mongo-repositories"
import { createKycProof, verifyNidProof } from "@/lib/kyc/proof"
import { db } from "@/lib/db"
import { appUsers } from "@/lib/db/schema"
import { eq } from "drizzle-orm"

export const runtime = "nodejs"
// Didit scans can take a while; give the function more time than the default.
export const maxDuration = 60

// Checks that the selfie is a live person (passive liveness) and, when a reference
// portrait is supplied, that it matches that portrait (face match). Images are not stored.
//
// - Existing account: the caller must be logged in as that phone; the account is marked verified.
// - New account (not created yet): no login is needed; on success a signed kycProof is returned
//   and account creation must present it.
async function handle(request: NextRequest) {
  const incoming = await request.formData().catch(() => null)
  // Frames captured from the 7-step selfie video (frame0..frame6). Images only; the video is not stored.
  const frames = [0, 1, 2, 3, 4, 5, 6].map((i) => incoming?.get(`frame${i}`) ?? null).filter(validImage)
  const reference = incoming?.get("reference") ?? null
  const phoneRaw = String(incoming?.get("phone") ?? "")
  if (!phoneRaw) {
    return NextResponse.json({ error: "ফোন নম্বর পাওয়া যায়নি।" }, { status: 400 })
  }
  const phone = normalizePhone(phoneRaw)
  if (!verifyNidProof(String(incoming?.get("nidProof") ?? ""), phone)) {
    return NextResponse.json({ error: "আগে NID যাচাই সম্পন্ন করুন।" }, { status: 403 })
  }

  const users = await appUsersCollection()
  const existing = await users.findOne({ phoneNumber: phone })
  if (existing && !isSessionFor(tokenFromRequest(request), phone)) {
    return NextResponse.json({ error: "আবার লগইন করুন।" }, { status: 401 })
  }

  if (frames.length < 2) {
    return NextResponse.json({ error: "সেলফি ভিডিও থেকে ছবি পাওয়া যায়নি। আবার চেষ্টা করুন।" }, { status: 400 })
  }

  // Liveness must pass on the first and the last frame of the video.
  let livenessStatus = "passed"
  for (const frame of [frames[0], frames[frames.length - 1]]) {
    const livenessForm = new FormData()
    livenessForm.append("user_image", frame)
    const liveness = await diditPostForm("/passive-liveness/", livenessForm)
    if (liveness.status === 503) return NextResponse.json({ error: "পরিচয় যাচাই এখনো চালু হয়নি।" }, { status: 503 })
    if (!liveness.ok) return NextResponse.json({ error: "সেলফি যাচাই করা যায়নি।" }, { status: 502 })
    const livenessBlock = (liveness.data.liveness ?? {}) as Record<string, unknown>
    const status = String(livenessBlock.status ?? "").toLowerCase()
    if (status !== "passed" && status !== "approved") {
      livenessStatus = status
      break
    }
  }

  let faceMatch: { status: string; score: number | null; warnings: string; keys: string } | null = null
  if (validImage(reference)) {
    const faceForm = new FormData()
    faceForm.append("user_image", frames[0])
    faceForm.append("ref_image", reference)
    const match = await diditPostForm("/face-match/", faceForm)
    if (match.ok) {
      // Didit nests each check under its own key (liveness, face_search, ...). Read the nested
      // face_match block when present, otherwise the top level, so a correct "Approved" is not lost.
      const block = ((match.data.face_match ?? match.data) ?? {}) as Record<string, unknown>
      const score = typeof block.score === "number" ? block.score : null
      faceMatch = {
        status: String(block.status ?? "").toLowerCase(),
        score,
        warnings: JSON.stringify(block.warnings ?? []).slice(0, 300),
        keys: Object.keys(match.data).join(","),
      }
    } else {
      return NextResponse.json({ error: "মুখ মেলানো যায়নি, আবার চেষ্টা করুন।" }, { status: 502 })
    }
  }

  // Diagnostic only: statuses and score, never images or personal data.
  console.log("[kyc-owned] selfie decision", { liveness: livenessStatus, faceMatch, hasReference: validImage(reference) })

  // Face match passes only when Didit itself returns "same person" (status approved/passed).
  const faceOk = faceMatch ? faceMatch.status === "approved" || faceMatch.status === "passed" : true
  const passed = (livenessStatus === "passed" || livenessStatus === "approved") && faceOk

  let kycProof: string | null = null
  if (passed) {
    if (existing) {
      await users.updateOne({ phoneNumber: phone }, { $set: { nidVerified: true, updatedAt: new Date() } })
      await db.update(appUsers).set({ nidVerified: true, updatedAt: new Date() }).where(eq(appUsers.phoneNumber, phone))
    } else {
      kycProof = createKycProof(phone)
    }
  }

  return NextResponse.json({
    liveness: { status: livenessStatus },
    faceMatch,
    passed,
    kycProof,
  })
}

// Always answer with JSON, so the app never receives an HTML/plain-text crash page.
export async function POST(request: NextRequest) {
  try {
    return await handle(request)
  } catch (error) {
    console.error("[kyc-owned] unexpected error", error)
    return NextResponse.json({ error: "সার্ভারে সমস্যা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।" }, { status: 500 })
  }
}
