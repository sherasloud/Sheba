import { NextRequest, NextResponse } from "next/server"
import { appUsersCollection, transactionsCollection } from "@/lib/db/mongo-repositories"

export const runtime = "nodejs"

const digitsOnly = (value: unknown) => String(value ?? "").replace(/\D/g, "")
const normalizeName = (value: unknown) => String(value ?? "").trim().replace(/\s+/g, " ").toLowerCase()

// Step 1 of PIN recovery: NID, Sheba number and account name must all belong to the same
// verified account, and the account must have a transaction in the last 30 days.
// Returns only a yes/no answer; the phone number is never sent back to the browser.
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}))
    const nid = digitsOnly(body.nidNumber)
    const phone = digitsOnly(body.phone)
    const name = normalizeName(body.name)

    if (!/^\d{10,17}$/.test(nid) || !/^01\d{9}$/.test(phone) || !name) {
      return NextResponse.json({ success: false, message: "NID, Sheba নম্বর ও নাম সঠিকভাবে দিন" }, { status: 400 })
    }

    const phoneForms = [phone, `88${phone}`, `+88${phone}`]
    const user = await (await appUsersCollection()).findOne({ phoneNumber: { $in: phoneForms } })
    if (!user || user.nidVerified !== true || digitsOnly(user.nidNumber) !== nid) {
      return NextResponse.json({ success: false, message: "এই তথ্যের সঙ্গে মিল পাওয়া যায়নি" }, { status: 404 })
    }
    if (normalizeName(user.fullName) !== name) {
      return NextResponse.json({ success: false, message: "নাম মিলছে না" }, { status: 404 })
    }

    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    const recent = await (await transactionsCollection()).countDocuments({ phonenumber: { $in: phoneForms }, createdAt: { $gte: since } }, { limit: 1 })
    if (recent < 1) {
      return NextResponse.json({ success: false, message: "গত ৩০ দিনে এই অ্যাকাউন্টে কোনো লেনদেন নেই" }, { status: 403 })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("[v0] forgot-pin lookup failed:", error)
    return NextResponse.json({ success: false, message: "এখন যাচাই করা যাচ্ছে না। পরে আবার চেষ্টা করুন।" }, { status: 500 })
  }
}
