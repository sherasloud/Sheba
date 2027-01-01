import { type NextRequest, NextResponse } from "next/server"
import { isSessionFor, normalizePhone, tokenFromRequest } from "@/lib/auth/session"
import { invoicePhone, settleInvoice } from "@/lib/paystation"

/** Lets the signed-in user re-check their own top-up, so a slow payment is still credited. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null)
  const invoice = typeof body?.invoice === "string" ? body.invoice.trim() : ""
  const phone = invoicePhone(invoice)
  if (!phone) return NextResponse.json({ success: false, message: "Invalid invoice" }, { status: 400 })
  if (!isSessionFor(tokenFromRequest(request), normalizePhone(phone))) {
    return NextResponse.json({ success: false, message: "PIN দিয়ে আবার লগইন করুন" }, { status: 401 })
  }
  return NextResponse.json({ success: true, ...(await settleInvoice(invoice)) }, { headers: { "Cache-Control": "no-store" } })
}

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
