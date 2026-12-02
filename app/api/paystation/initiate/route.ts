import { NextResponse } from "next/server"

const PAYSTATION_API_URL = "https://api.paystation.com.bd/initiate-payment"

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const amount = Number(body.amount)
    const phoneNumber = String(body.phoneNumber || "").trim()
    const userName = String(body.userName || "Customer").trim()
    const userEmail = String(body.userEmail || "customer@sheba.com").trim()

    if (!Number.isFinite(amount) || amount < 10 || amount > 9000000 || !phoneNumber) {
      return NextResponse.json({ success: false, message: "Invalid amount or phone number" }, { status: 400 })
    }

    const merchantId = process.env.PAYSTATION_MERCHANT_ID || process.env.PAYSTATION_STORE_ID
    const password = process.env.PAYSTATION_PASSWORD
    const storeId = process.env.PAYSTATION_STORE_ID || merchantId
    if (!merchantId || !password || !storeId) {
      console.error("[v0] PayStation credentials are not configured")
      return NextResponse.json({ success: false, message: "PayStation is not configured" }, { status: 503 })
    }

    const invoiceNumber = `SHEBA-${phoneNumber}-${Date.now()}-${cryptoRandomSuffix()}`
    const origin = new URL(request.url).origin
    const callbackUrl = new URL("/api/paystation/callback", process.env.NEXT_PUBLIC_APP_URL || origin).toString()
    const response = await fetch(PAYSTATION_API_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        merchantId,
      },
      body: JSON.stringify({
        merchantId,
        store_id: storeId,
        password,
        invoice_number: invoiceNumber,
        payment_amount: amount.toFixed(2),
        currency: "BDT",
        reference: `Sheba wallet top-up ${invoiceNumber}`,
        checkout_items: "Sheba wallet top-up",
        cust_name: userName,
        cust_phone: phoneNumber,
        cust_email: userEmail,
        callback_url: callbackUrl,
      }),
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

