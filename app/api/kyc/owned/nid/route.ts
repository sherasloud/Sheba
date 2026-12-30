import { NextRequest, NextResponse } from "next/server"
import { diditPostForm, validImage } from "@/lib/kyc/didit"
import { createNidProof } from "@/lib/kyc/proof"
import { normalizePhone } from "@/lib/auth/session"

export const runtime = "nodejs"
// Didit scans can take a while; give the function more time than the default.
export const maxDuration = 60

// Scans the NID card (front, optional back) and returns only the fields the app shows.
// Images are forwarded to Didit and not stored here.
async function handle(request: NextRequest) {
  const incoming = await request.formData().catch(() => null)
  const front = incoming?.get("front") ?? null
  const back = incoming?.get("back") ?? null
  if (!validImage(front) || !validImage(back)) {
    return NextResponse.json({ error: "NID-এর সামনে ও পেছনের ছবি দুটোই দিন (JPG/PNG, ৫MB-এর কম)।" }, { status: 400 })
  }

  const phoneRaw = String(incoming?.get("phone") ?? "")
  if (!phoneRaw) return NextResponse.json({ error: "ফোন নম্বর পাওয়া যায়নি।" }, { status: 400 })
  const phone = normalizePhone(phoneRaw)

  const form = new FormData()
  form.append("front_image", front)
  form.append("back_image", back)

  const result = await diditPostForm("/id-verification/", form)
  if (result.status === 503) return NextResponse.json({ error: "পরিচয় যাচাই এখনো চালু হয়নি।" }, { status: 503 })
  if (!result.ok) return NextResponse.json({ error: "NID স্ক্যান করা যায়নি, আবার চেষ্টা করুন।" }, { status: 502 })

  const id = (result.data.id_verification ?? {}) as Record<string, unknown>
  const status = String(id.status ?? "").toLowerCase()
  // Only an approved NID scan may continue to the selfie step.
  if (status !== "approved") {
    return NextResponse.json({ error: "NID যাচাই হয়নি। ছবি স্পষ্ট ও সম্পূর্ণ NID-এর হতে হবে।" }, { status: 422 })
  }
  return NextResponse.json({
    nidProof: createNidProof(phone, String(id.document_number ?? "").replace(/\D/g, "")),
    requestId: result.data.request_id ?? null,
    status,
    details: {
      firstName: id.first_name ?? null,
      lastName: id.last_name ?? null,
      documentNumber: id.document_number ?? null,
      dateOfBirth: id.date_of_birth ?? null,
      expirationDate: id.expiration_date ?? null,
      nationality: id.nationality ?? null,
      placeOfBirth: id.place_of_birth ?? null,
      bloodGroup: (id.extra_fields as Record<string, unknown> | undefined)?.blood_group ?? null,
    },
    warnings: Array.isArray(id.warnings) ? id.warnings.length : 0,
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
