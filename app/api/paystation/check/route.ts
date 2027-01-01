import { type NextRequest, NextResponse } from "next/server"
import { isSessionFor, normalizePhone, readSession, tokenFromRequest } from "@/lib/auth/session"
import { invoicePhone, settleInvoice, settleOpenPayments } from "@/lib/paystation"

/** Lets the signed-in user re-check their own top-up, so a slow payment is still credited. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null)
  const invoice = typeof body?.invoice === "string" ? body.invoice.trim() : ""

  // Without an invoice: re-check all of the signed-in customer's unfinished top-ups.
  if (!invoice) {
    const session = readSession(tokenFromRequest(request))
    if (!session) return NextResponse.json({ success: false, message: "PIN দিয়ে আবার লগইন করুন" }, { status: 401 })
    try {
      return NextResponse.json({ success: true, credited: await settleOpenPayments(session.phone) })
    } catch (error) {
      console.error("[v0] PayStation re-check failed", error)
      return NextResponse.json({ success: false }, { status: 500 })
    }
  }

  const phone = invoicePhone(invoice)
  if (!phone) return NextResponse.json({ success: false, message: "Invalid invoice" }, { status: 400 })
  if (!isSessionFor(tokenFromRequest(request), normalizePhone(phone))) {
    return NextResponse.json({ success: false, message: "PIN দিয়ে আবার লগইন করুন" }, { status: 401 })
  }
  return NextResponse.json({ success: true, ...(await settleInvoice(invoice)) }, { headers: { "Cache-Control": "no-store" } })
}

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
