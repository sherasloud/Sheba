import "server-only"
import { eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { transactions } from "@/lib/db/schema"
import { getDatabase } from "@/lib/db/mongodb"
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
export type SettleResult = {
  state: "success" | "processing" | "failed" | "unverified" | "review"
  amount?: number
  /** PayStation's own status word, shown to support when something is stuck. */
  providerStatus?: string
}

/** Every top-up we start, so a paid one can be found and credited without the customer's phone. */
interface PaymentRecord {
  _id: string // invoice number
  phone: string
  amount: number
  state: "open" | SettleResult["state"]
  providerStatus?: string
  createdAt: Date
  checkedAt?: Date
}

const DAY = 24 * 60 * 60 * 1000
const CHECK_WINDOW = 7 * DAY

async function paymentRecords() {
  return (await getDatabase()).collection<PaymentRecord>("paystationPayments")
}

export async function recordStartedPayment(invoiceNumber: string, phone: string, amount: number) {
  await (await paymentRecords()).insertOne({ _id: invoiceNumber, phone, amount, state: "open", createdAt: new Date() })
}

/** Re-checks this customer's recent top-ups that are not credited yet. Returns the ones credited now. */
export async function settleOpenPayments(phone: string): Promise<number> {
  const open = await (await paymentRecords())
    .find({ phone, state: { $ne: "success" }, createdAt: { $gte: new Date(Date.now() - CHECK_WINDOW) } })
    .sort({ createdAt: -1 })
    .limit(5)
    .toArray()
  const results = await Promise.all(open.map((payment) => settleInvoice(payment._id)))
  return results.reduce((total, result) => total + (result.state === "success" ? result.amount ?? 0 : 0), 0)
}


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
  if (byInvoice?.status === "success" || !trxId) return byInvoice

  const byTrxId = await lookUp("/v2/transaction-status", {
    headers: { Accept: "application/json", "Content-Type": "application/json", merchantId, password },
    body: JSON.stringify({ trxId }),
  }, invoiceNumber)
  return byTrxId?.status === "success" ? byTrxId : byInvoice ?? byTrxId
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
  const result = await checkAndCredit(invoiceNumber, trxId)
  if (invoicePhone(invoiceNumber)) {
    console.log("[v0] PayStation check", { invoiceNumber, ...result })
    // Bookkeeping only: a failure here must not hide a payment that was credited.
    await paymentRecords()
      .then((records) => records.updateOne(
        { _id: invoiceNumber },
        { $set: { state: result.state, providerStatus: result.providerStatus ?? "", checkedAt: new Date() } },
      ))
      .catch((error) => console.error("[v0] Could not update PayStation record", { invoiceNumber, error }))
  }
  return result
}

const NOT_PAID = ["failed", "fail", "cancelled", "canceled", "cancel", "refund", "refunded", "expired"]

async function checkAndCredit(invoiceNumber: string, trxId: string): Promise<SettleResult> {
  const invoice = INVOICE_PATTERN.exec(invoiceNumber)
  if (!invoice) return { state: "failed" }
  const [, phone, createdAt, brand] = invoice

  // Phone comes from our own invoice and the amount from PayStation, never from the caller.
  const payment = await verifyPayment(invoiceNumber, trxId)
  if (!payment) {
    console.error("[v0] PayStation payment could not be verified", { invoiceNumber, trxId })
    return { state: "unverified" }
  }
  const providerStatus = payment.status
  // Only a clear "not paid" answer counts as failed. Anything unknown is checked again later.
  if (NOT_PAID.includes(providerStatus)) return { state: "failed", providerStatus }
  if (providerStatus !== "success") return { state: "processing", providerStatus }

  const amount = creditableAmount(payment)
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    console.error("[v0] PayStation amount needs manual review", { invoiceNumber, payment })
    return { state: "review", providerStatus }
  }

  const transactionId = `PAYSTATION-${invoiceNumber}`
  try {
    if (Number(createdAt) < MONGO_CREDIT_START) {
      const oldCredit = await db.query.transactions.findFirst({ where: eq(transactions.id, transactionId) })
      if (oldCredit) {
        console.error("[v0] PayStation payment was credited in Neon; needs manual review", { invoiceNumber })
        return { state: "review", providerStatus }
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
      return { state: "review", providerStatus }
    }
    return { state: "success", amount, providerStatus }
  } catch (error) {
    console.error("[v0] PayStation payment verified but wallet credit failed", { invoiceNumber, error })
    return { state: "review", providerStatus }
  }
}
