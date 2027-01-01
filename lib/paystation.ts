import "server-only"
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

type Payment = { status: string; paid: number; requested: number }

/**
 * success: credited now or earlier. processing: PayStation has not finished.
 * failed: PayStation says it was not paid. unverified: PayStation gave no usable answer.
 * review: paid, but could not be credited; checking again later is safe.
 */
export type SettleResult = { state: "success" | "processing" | "failed" | "unverified" | "review"; amount?: number }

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
      paid: Number(data.payment_amount),
      requested: Number(data.request_amount),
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

/** The phone number inside one of our own invoices, or null when it is not ours. */
export function invoicePhone(invoiceNumber: string): string | null {
  return INVOICE_PATTERN.exec(invoiceNumber)?.[1] ?? null
}

// Wallets hold whole taka. Never credit more than was paid.
function creditableAmount({ paid, requested }: Payment): number {
  if (Number.isSafeInteger(requested) && requested > 0 && paid >= requested) return requested
  return Number.isFinite(paid) ? Math.floor(paid) : 0
}

/** Asks PayStation about one invoice and credits the wallet if it was paid. Safe to call repeatedly. */
export async function settleInvoice(invoiceNumber: string, trxId = ""): Promise<SettleResult> {
  const invoice = INVOICE_PATTERN.exec(invoiceNumber)
  if (!invoice) return { state: "failed" }
  const [, phone, createdAt, brand] = invoice

  // Phone comes from our own invoice and the amount from PayStation, never from the caller.
  const payment = await verifyPayment(invoiceNumber, trxId)
  if (!payment) {
    console.error("[v0] PayStation payment could not be verified", { invoiceNumber, trxId })
    return { state: "unverified" }
  }
  if (payment.status === "processing") return { state: "processing" }
  if (payment.status !== "success") return { state: "failed" }

  const amount = creditableAmount(payment)
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    console.error("[v0] PayStation amount needs manual review", { invoiceNumber, payment })
    return { state: "review" }
  }

  const transactionId = `PAYSTATION-${invoiceNumber}`
  try {
    if (Number(createdAt) < MONGO_CREDIT_START) {
      const oldCredit = await db.query.transactions.findFirst({ where: eq(transactions.id, transactionId) })
      if (oldCredit) {
        console.error("[v0] PayStation payment was credited in Neon; needs manual review", { invoiceNumber })
        return { state: "review" }
      }
    }

    const result = await creditWalletOnce({
      transactionId,
      phone,
      amount,
      type: "add_money",
      description: `PayStation ${brand ?? "card"} top-up ${invoiceNumber}`,
    })
    if (result === "user_not_found") {
      console.error("[v0] PayStation payment has no Sheba account", { invoiceNumber, phone })
      return { state: "review" }
    }
    return { state: "success", amount }
  } catch (error) {
    console.error("[v0] PayStation payment verified but wallet credit failed", { invoiceNumber, error })
    return { state: "review" }
  }
}
