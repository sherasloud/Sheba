import { NextRequest, NextResponse } from "next/server"
import { verifyStoredOTP } from "@/lib/otp-store"
import { appUsersCollection } from "@/lib/db/mongo-repositories"
import { createPinProof } from "@/lib/kyc/proof"

// Checks the OTP sent to the account's phone and returns a short-lived proof for PIN reset.
export async function POST(request: NextRequest) {
  try {
    const { phone, otp } = await request.json()
    const normalizedPhone = String(phone || "").replace(/\D/g, "")
    if (!/^01\d{9}$/.test(normalizedPhone) || typeof otp !== "string" && typeof otp !== "number") {
      return NextResponse.json({ success: false, message: "ফোন নম্বর ও OTP দিন" }, { status: 400 })
    }

    const result = await verifyStoredOTP(normalizedPhone, String(otp))
    if (!result.success) {
      return NextResponse.json({ success: false, message: result.message }, { status: 401 })
    }

    const user = await (await appUsersCollection()).findOne({ phoneNumber: normalizedPhone })
    if (!user || user.nidVerified !== true) {
      return NextResponse.json({ success: false, message: "এই নম্বরে যাচাই করা অ্যাকাউন্ট পাওয়া যায়নি" }, { status: 404 })
    }

    return NextResponse.json({ success: true, pinProof: createPinProof(normalizedPhone) })
  } catch (error) {
    console.error("[pin-reset] verify failed", error)
    return NextResponse.json({ success: false, message: "সার্ভারে সমস্যা হয়েছে" }, { status: 500 })
  }
}
