import { NextRequest, NextResponse } from "next/server"
import { appUsersCollection, transactionsCollection } from "@/lib/db/mongo-repositories"
import { createPinProof } from "@/lib/kyc/proof"
import { DIDIT_BASE } from "@/lib/kyc/didit"

export const runtime = "nodejs"

const digitsOnly = (value: unknown) => String(value ?? "").replace(/\D/g, "")

// Issues a PIN-reset proof only when Didit's own decision for this session is Approved
// and the document it read belongs to the account's NID. The browser cannot fake this.
export async function POST(request: NextRequest) {
  try {
    const { sessionId, phone } = await request.json()
    const normalizedPhone = digitsOnly(phone)
    const id = typeof sessionId === "string" ? sessionId.trim() : ""
    if (!/^01\d{9}$/.test(normalizedPhone) || !/^[0-9a-f-]{36}$/i.test(id)) {
      return NextResponse.json({ success: false, message: "Invalid request" }, { status: 400 })
    }

    const apiKey = process.env.DIDIT_API_KEY || process.env.DIDIT_API_KEY_2 || process.env.DIDIT_API_KEY_3
    if (!apiKey) return NextResponse.json({ success: false, message: "Verification not configured" }, { status: 503 })

    const decisionResponse = await fetch(`${DIDIT_BASE}/session/${id}/decision/`, {
      headers: { "x-api-key": apiKey },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    })
    if (!decisionResponse.ok) return NextResponse.json({ success: false, message: "যাচাই পাওয়া যায়নি" }, { status: 502 })
    const decision = (await decisionResponse.json().catch(() => ({}))) as Record<string, unknown>

    if (String(decision.status ?? "").toLowerCase() !== "approved") {
      return NextResponse.json({ success: false, message: "পরিচয় যাচাই সম্পন্ন হয়নি" }, { status: 403 })
    }

    // The session must have been started for this phone.
    let vendor: { phone?: string } = {}
    try { vendor = JSON.parse(String(decision.vendor_data ?? "{}")) } catch { vendor = {} }
    if (digitsOnly(vendor.phone) !== normalizedPhone) {
      return NextResponse.json({ success: false, message: "এই যাচাই এই নম্বরের নয়" }, { status: 403 })
    }

    const user = await (await appUsersCollection()).findOne({ phoneNumber: normalizedPhone })
    if (!user || user.nidVerified !== true || !user.nidNumber) {
      return NextResponse.json({ success: false, message: "যাচাই করা অ্যাকাউন্ট পাওয়া যায়নি" }, { status: 404 })
    }

    // The NID read from the document in this session must match the account's NID.
    const ids = Array.isArray(decision.id_verifications) ? (decision.id_verifications as Record<string, unknown>[]) : []
    const documentNumbers = ids.map((item) => digitsOnly(item.document_number)).filter(Boolean)
    if (!documentNumbers.includes(digitsOnly(user.nidNumber))) {
      return NextResponse.json({ success: false, message: "NID মেলেনি" }, { status: 403 })
    }

    // Recovery also needs at least one transaction on this account in the last 30 days.
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    const recent = await (await transactionsCollection()).countDocuments({ phonenumber: { $in: [normalizedPhone, `88${normalizedPhone}`, `+88${normalizedPhone}`] }, createdAt: { $gte: since } }, { limit: 1 })
    if (recent < 1) {
      return NextResponse.json({ success: false, message: "গত ৩০ দিনে এই অ্যাকাউন্টে কোনো লেনদেন নেই" }, { status: 403 })
    }

    return NextResponse.json({ success: true, pinProof: createPinProof(normalizedPhone) })
  } catch (error) {
    console.error("[pin-proof] failed", error)
    return NextResponse.json({ success: false, message: "সার্ভারে সমস্যা হয়েছে" }, { status: 500 })
  }
}
