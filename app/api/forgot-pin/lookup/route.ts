import { NextRequest, NextResponse } from "next/server"
import { inArray } from "drizzle-orm"
import { db } from "@/lib/db"
import { appUsers } from "@/lib/db/schema"
import { appUsersCollection, transactionsCollection } from "@/lib/db/mongo-repositories"
import { phoneForms } from "@/lib/kyc/verified"

export const runtime = "nodejs"

const digitsOnly = (value: unknown) => String(value ?? "").replace(/\D/g, "")

// Step 1 of PIN recovery: the NID and Sheba number must belong to the same verified account
// (checked in both stores, since verification is written to both), and the account must have
// a transaction in the last 30 days. Returns only yes/no; the phone is never sent back.
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}))
    const nid = digitsOnly(body.nidNumber)
    const phone = digitsOnly(body.phone)

    if (!/^\d{10,17}$/.test(nid) || !/^01\d{9}$/.test(phone)) {
      return NextResponse.json({ success: false, message: "NID ও Sheba নম্বর সঠিকভাবে দিন" }, { status: 400 })
    }

    const forms = phoneForms(phone)
    const mongoUser = await (await appUsersCollection()).findOne({ phoneNumber: { $in: forms } })
    const neonUser = await db.query.appUsers.findFirst({
      where: inArray(appUsers.phoneNumber, forms),
      columns: { nidVerified: true, nidNumber: true },
    })

    const matches = (record: { nidVerified: boolean | null; nidNumber: string | null } | null | undefined) =>
      !!record && record.nidVerified === true && digitsOnly(record.nidNumber) === nid

    if (!matches(mongoUser) && !matches(neonUser)) {
      return NextResponse.json({ success: false, message: "এই তথ্যের সঙ্গে মিল পাওয়া যায়নি" }, { status: 404 })
    }

    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    const recent = await (await transactionsCollection()).countDocuments({ phonenumber: { $in: forms }, createdAt: { $gte: since } }, { limit: 1 })
    if (recent < 1) {
      return NextResponse.json({ success: false, message: "গত ৩০ দিনে এই অ্যাকাউন্টে কোনো লেনদেন নেই" }, { status: 403 })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("[v0] forgot-pin lookup failed:", error)
    return NextResponse.json({ success: false, message: "এখন যাচাই করা যাচ্ছে না। পরে আবার চেষ্টা করুন।" }, { status: 500 })
  }
}
