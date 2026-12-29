import { NextResponse, NextRequest } from "next/server"
import { inArray } from "drizzle-orm"
import { db } from "@/lib/db"
import { appUsers } from "@/lib/db/schema"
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

    const user = await db.query.appUsers.findFirst({
      where: inArray(appUsers.phoneNumber, phonesToTry),
      columns: {
        nidVerified: true,
        nidNumber: true,
      },
    })

    const normalizedPhone = phone.replace(/[^0-9]/g, "")
    const isDemoAccount = normalizedPhone === "01914255406" || normalizedPhone === "8801914255406"
    // Verification is written to both stores; the Mongo record is the primary account and can exist
    // without a Neon row, so either one being verified counts.
    const mongoUser = await (await appUsersCollection()).findOne({ phoneNumber: { $in: phonesToTry } })
    const isVerified = !isDemoAccount && (user?.nidVerified === true || mongoUser?.nidVerified === true)

    return NextResponse.json({
      success: true,
      data: {
        isVerified,
        nidVerified: isVerified,
        faceVerified: false,
        verifiedAt: null,
        nidNumber: user?.nidNumber ?? null,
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
