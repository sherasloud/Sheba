import { NextResponse } from "next/server"
import { settleInvoice } from "@/lib/paystation"

async function handleCallback(request: Request, callbackData: Record<string, unknown> = {}) {
  const url = new URL(request.url)
  const getValue = (...keys: string[]) => {
    for (const key of keys) {
      const value = callbackData[key] ?? url.searchParams.get(key)
      if (value !== undefined && value !== null && String(value).trim()) return String(value).trim()
    }
    return ""
  }
  const invoiceNumber = getValue("invoice_number", "invoiceNumber", "invoice", "invoice_id", "order_id", "orderId")
  const trxId = getValue("trx_id", "trxId", "transaction_id", "transactionId", "transaction_ref")

  const result = await settleInvoice(invoiceNumber, trxId)
  const target = new URL("/add-money", url.origin)
  // "pending" makes the page keep checking; only a clear "not paid" answer is shown as failed.
  target.searchParams.set("payment", result.state === "success" || result.state === "failed" ? result.state : "pending")
  if (invoiceNumber) target.searchParams.set("invoice", invoiceNumber)
  if (result.amount !== undefined) target.searchParams.set("amount", String(result.amount))
  return NextResponse.redirect(target, 303)
}

export async function GET(request: Request) {
  return handleCallback(request)
}

export async function POST(request: Request) {
  const body = await request.text()
  const contentType = request.headers.get("content-type") || ""
  if (contentType.includes("application/json")) {
    let data: Record<string, unknown>
    try {
      data = JSON.parse(body)
    } catch {
      return NextResponse.json({ success: false, message: "Invalid callback payload" }, { status: 400 })
    }
    return handleCallback(request, data ?? {})
  }
  return handleCallback(request, Object.fromEntries(new URLSearchParams(body)))
}

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
