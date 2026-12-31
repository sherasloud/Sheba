import { NextResponse } from "next/server"
import { eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { transactions } from "@/lib/db/schema"
import { creditWalletOnce } from "@/lib/db/mongo-repositories"

// Set PAYSTATION_BASE_URL=https://sandbox.paystation.com.bd for test runs; defaults to live.
const PAYSTATION_BASE_URL = (process.env.PAYSTATION_BASE_URL || "https://api.paystation.com.bd").replace(/\/$/, "")

// Invoices are created by /api/paystation/initiate as SHEBA-<phone>-<ms timestamp>-<random>[-<brand>].
const INVOICE_PATTERN = /^SHEBA-(\d{10,15})-(\d{13})-[A-Z0-9]+(?:-(VISA|MASTERCARD|AMEX))?$/

// Before this moment top-ups were credited in Neon. Older invoices are checked there first,
// so reopening an old callback link cannot credit the same payment again in MongoDB.
const MONGO_CREDIT_START = Date.parse("2026-12-31T04:00:00Z")

type Payment = { status: string; amount: number }

async function lookUp(path: string, init: RequestInit, invoiceNumber: string): Promise<Payment | null> {
  try {
    const response = await fetch(`${PAYSTATION_BASE_URL}${path}`, {
      ...init,
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    })
    const payload = await response.json().catch(() => null)
    const data = payload?.data
    // The payment must belong to this exact invoice, otherwise one paid transaction id
    // could be reused to credit many made-up invoices.
    if (!response.ok || !data || String(data.invoice_number ?? "").trim() !== invoiceNumber) return null
    return {
      status: String(data.trx_status ?? "").trim().toLowerCase(),
      amount: Number(data.payment_amount),
    }
  } catch (error) {
    console.error("[v0] PayStation status check failed", { path, invoiceNumber, error })
    return null
  }
}

async function verifyPayment(invoiceNumber: string, trxId: string): Promise<Payment | null> {
  const merchantId = process.env.PAYSTATION_MERCHANT_ID || process.env.PAYSTATION_STORE_ID || process.env.PAYSTATTION_MERCHANT_ID
  const password = process.env.PAYSTATION_PASSWORD
  if (!merchantId || !password) {
    console.error("[v0] PayStation merchant credentials are not configured")
    return null
  }

  const byInvoice = await lookUp("/transaction-status", {
    headers: { Accept: "application/json", merchantId, password },
    body: new URLSearchParams({ invoice_number: invoiceNumber }),
  }, invoiceNumber)
  if (byInvoice || !trxId) return byInvoice

  return lookUp("/v2/transaction-status", {
    headers: { Accept: "application/json", "Content-Type": "application/json", merchantId, password },
    body: JSON.stringify({ trxId }),
  }, invoiceNumber)
}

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

  const finish = (payment: "success" | "failed" | "pending", amount?: number) => {
    const target = new URL("/add-money", url.origin)
    target.searchParams.set("payment", payment)
    if (invoiceNumber) target.searchParams.set("invoice", invoiceNumber)
    if (amount !== undefined) target.searchParams.set("amount", String(amount))
    return NextResponse.redirect(target, 303)
  }

  const invoice = INVOICE_PATTERN.exec(invoiceNumber)
  if (!invoice) return finish("failed")
  const [, phone, createdAt, brand] = invoice

  // Phone comes from our own invoice and the amount from PayStation, never from the callback URL.
  const payment = await verifyPayment(invoiceNumber, trxId)
  if (!payment) {
    console.error("[v0] PayStation payment could not be verified", { invoiceNumber, trxId })
    return finish("failed")
  }
  if (payment.status === "processing") return finish("pending")
  if (payment.status !== "success") return finish("failed")
  if (!Number.isSafeInteger(payment.amount) || payment.amount <= 0) {
    console.error("[v0] PayStation amount needs manual review", { invoiceNumber, amount: payment.amount })
    return finish("pending")
  }

  const transactionId = `PAYSTATION-${invoiceNumber}`
  try {
    if (Number(createdAt) < MONGO_CREDIT_START) {
      const oldCredit = await db.query.transactions.findFirst({ where: eq(transactions.id, transactionId) })
      if (oldCredit) {
        console.error("[v0] PayStation payment was credited in Neon; needs manual review", { invoiceNumber })
        return finish("pending")
      }
    }

    const result = await creditWalletOnce({
      transactionId,
      phone,
      amount: payment.amount,
      type: "add_money",
      description: `PayStation ${brand ?? "card"} top-up ${invoiceNumber}`,
    })
    if (result === "user_not_found") {
      console.error("[v0] PayStation payment has no Sheba account", { invoiceNumber, phone })
      return finish("pending")
    }
    return finish("success", payment.amount)
  } catch (error) {
    // Paid but not credited: reopening the same callback link is safe and retries the credit.
    console.error("[v0] PayStation payment verified but wallet credit failed", { invoiceNumber, error })
    return finish("pending")
  }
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
