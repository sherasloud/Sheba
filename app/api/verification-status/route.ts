import { NextResponse, NextRequest } from "next/server"
import { appUsersCollection } from "@/lib/db/mongo-repositories"

export async function GET(request: NextRequest) {
  try {
    const phone = request.nextUrl.searchParams.get("phone")

    if (!phone) {
      return NextResponse.json(
        { success: false, message: "Phone number is required" },
        { status: 400 }
      )
    }

    // Stored numbers may be saved as 01…, 8801… or +8801…; try every form, like get-profile does.
    const original = phone.trim()
    const digits = original.replace(/\D/g, "")
    const local = digits.startsWith("880") ? `0${digits.slice(3)}` : digits
    const withCountry = local.startsWith("0") ? `880${local.slice(1)}` : local
    const phonesToTry = [...new Set([original, local, withCountry, `+${withCountry}`])].filter((p) => p.length >= 10)

    const normalizedPhone = phone.replace(/[^0-9]/g, "")
    const isDemoAccount = normalizedPhone === "01914255406" || normalizedPhone === "8801914255406"
    // Mongo is the only account store.
    const mongoUser = await (await appUsersCollection()).findOne({ phoneNumber: { $in: phonesToTry } })
    const isVerified = !isDemoAccount && mongoUser?.nidVerified === true

    return NextResponse.json({
      success: true,
      data: {
        isVerified,
        nidVerified: isVerified,
        faceVerified: false,
        verifiedAt: null,
        nidNumber: mongoUser?.nidNumber ?? null,
      },
    })
  } catch (error) {
    console.error("[v0] Error in verification-status:", error)
    return NextResponse.json(
      { success: false, message: "An error occurred. Please try again." },
      { status: 500 }
    )
  }
}
