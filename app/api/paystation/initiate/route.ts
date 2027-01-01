import { NextResponse } from "next/server"
import { normalizePhone } from "@/lib/auth/session"
import { recordStartedPayment } from "@/lib/paystation"

// Set PAYSTATION_BASE_URL=https://sandbox.paystation.com.bd for test runs; defaults to live.
const PAYSTATION_BASE_URL = (process.env.PAYSTATION_BASE_URL || "https://api.paystation.com.bd").replace(/\/$/, "")
const PAYSTATION_API_URL = `${PAYSTATION_BASE_URL}/initiate-payment`

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const amount = Number(body.amount)
    const phoneNumber = normalizePhone(String(body.phoneNumber || ""))
    const userName = String(body.userName || "Customer").trim()
    const userEmail = String(body.userEmail || "customer@sheba.com").trim()

    if (!Number.isInteger(amount) || amount < 10 || amount > 9000000 || !/^01\d{9}$/.test(phoneNumber)) {
      return NextResponse.json({ success: false, message: "Amount must be a whole number between 10 and 9,000,000, and phone number is required" }, { status: 400 })
    }

    const merchantId = process.env.PAYSTATION_MERCHANT_ID || process.env.PAYSTATTION_MERCHANT_ID
    const password = process.env.PAYSTATION_PASSWORD
    if (!merchantId || !password) {
      console.error("[v0] PayStation merchant credentials are not configured")
      return NextResponse.json({ success: false, message: "PayStation merchant credentials are not configured" }, { status: 503 })
    }

    // Card brand travels inside the invoice number so the callback can record it.
    const rawCardType = String(body.cardType || "").toUpperCase().replace(/\s+/g, "")
    const cardBrand = rawCardType === "VISA" ? "VISA" : rawCardType === "MASTERCARD" ? "MASTERCARD" : rawCardType === "AMERICANEXPRESS" || rawCardType === "AMEX" ? "AMEX" : ""
    const invoiceNumber = `SHEBA-${phoneNumber}-${Date.now()}-${cryptoRandomSuffix()}${cardBrand ? `-${cardBrand}` : ""}`
    const origin = new URL(request.url).origin
    const callbackUrl = new URL("/api/paystation/callback", origin).toString()
    const payload = new URLSearchParams({
      merchantId,
      password,
      invoice_number: invoiceNumber,
      payment_amount: String(amount),
      currency: "BDT",
      pay_with_charge: "0",
      reference: `Sheba wallet top-up ${invoiceNumber}`,
      checkout_items: "Sheba wallet top-up",
      cust_name: userName,
      cust_phone: phoneNumber,
      cust_email: userEmail,
      callback_url: callbackUrl,
    })
    const response = await fetch(PAYSTATION_API_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: payload.toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    })

    const rawResponse = await response.text()
    let result: Record<string, unknown> | null = null
    try {
      const parsed: unknown = JSON.parse(rawResponse)
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        result = parsed as Record<string, unknown>
      }
    } catch {
      result = null
    }

    if (!response.ok || !result) {
      const providerMessage = typeof result?.message === "string" ? result.message : "Unable to start PayStation checkout"
      console.error("[v0] PayStation initiate failed", { httpStatus: response.status, providerMessage })
      return NextResponse.json({ success: false, message: providerMessage }, { status: 502 })
    }

    const nestedData = result.data && typeof result.data === "object"
      ? result.data as Record<string, unknown>
      : {}
    const redirectUrl = [
      result.payment_url,
      result.paymentUrl,
      result.checkout_url,
      result.checkoutUrl,
      result.redirect_url,
      result.redirectUrl,
      result.url,
      nestedData.payment_url,
      nestedData.paymentUrl,
      nestedData.checkout_url,
      nestedData.checkoutUrl,
      nestedData.redirect_url,
      nestedData.redirectUrl,
      nestedData.url,
    ].find((value): value is string => typeof value === "string" && /^https:\/\//i.test(value))

    if (!redirectUrl) {
      const providerMessage = typeof result.message === "string" ? result.message : "PayStation did not include a checkout URL"
      console.error("[v0] PayStation checkout URL missing", {
        statusCode: result.status_code,
        status: result.status,
        providerMessage,
      })
      return NextResponse.json({ success: false, message: providerMessage }, { status: 502 })
    }

    // No checkout without a server record: it is what lets a paid top-up be credited later.
    await recordStartedPayment(invoiceNumber, phoneNumber, amount)
    return NextResponse.json({ success: true, redirectUrl, invoiceNumber })
  } catch (error) {
    console.error("[v0] PayStation initiate error", error)
    return NextResponse.json({ success: false, message: "Unable to start payment" }, { status: 500 })
  }
}

function cryptoRandomSuffix() {
  return Math.random().toString(36).slice(2, 8).toUpperCase()
}

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

