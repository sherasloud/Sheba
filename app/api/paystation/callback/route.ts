import { NextResponse } from "next/server"
import type { AppUserDocument, TransactionDocument } from "@/lib/db/mongo-repositories"
import { adjustUserBalance, toBigInt, toLong } from "@/lib/db/mongo-repositories"
import { connectToDatabase } from "@/lib/db/mongodb"

const PAYSTATION_API = "https://api.paystation.com.bd"
const SUCCESS_STATUSES = new Set(["success"])

type JsonRecord = Record<string, unknown>
type SettlementResult =
  | { success: true; amount: number; duplicate: boolean }
  | { success: false; status: number; message: string }

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function readText(source: JsonRecord, ...keys: string[]): string {
  for (const key of keys) {
    const value = source[key]
    if ((typeof value === "string" || typeof value === "number") && String(value).trim()) {
      return String(value).trim()
    }
  }
  return ""
}

function readPhoneCandidates(invoiceNumber: string): string[] {
  const match = /^SHEBA-(.+)-\d+-[A-Z0-9]{6}$/i.exec(invoiceNumber)
  if (!match) return []

  const rawPhone = match[1]
  const digits = rawPhone.replace(/\D/g, "")
  if (digits.length < 10 || digits.length > 15) return []

  const candidates = new Set([rawPhone, digits])
  if (digits.startsWith("0")) candidates.add(`88${digits}`)
  if (digits.startsWith("880")) candidates.add(`0${digits.slice(3)}`)
  if (digits.startsWith("88") && !digits.startsWith("880")) candidates.add(`0${digits.slice(2)}`)
  return [...candidates]
}

async function verifyWithPayStation(invoiceNumber: string, transactionId: string, allowInvoiceFallback: boolean) {
  const merchantId = process.env.PAYSTATION_MERCHANT_ID
  if (!merchantId) return null

  const requests: Array<{ url: string; headers: HeadersInit; body: string }> = []
  if (transactionId) {
    requests.push({
      url: `${PAYSTATION_API}/v2/transaction-status`,
      headers: { Accept: "application/json", "Content-Type": "application/json", merchantId },
      body: JSON.stringify({ trxId: transactionId }),
    })
  }
  if (allowInvoiceFallback || !transactionId) {
    requests.push({
      url: `${PAYSTATION_API}/transaction-status`,
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded", merchantId },
      body: new URLSearchParams({ invoice_number: invoiceNumber }).toString(),
    })
  }

  for (const options of requests) {
    try {
      const response = await fetch(options.url, {
        method: "POST",
        headers: options.headers,
        body: options.body,
        cache: "no-store",
        signal: AbortSignal.timeout(5_000),
      })
      const payload: unknown = await response.json().catch(() => null)
      if (!response.ok || !isRecord(payload) || String(payload.status_code) !== "200" || String(payload.status).toLowerCase() !== "success") continue

      const data = isRecord(payload.data) ? payload.data : null
      if (!data || readText(data, "invoice_number") !== invoiceNumber) continue
      if (!SUCCESS_STATUSES.has(readText(data, "trx_status", "transaction_status", "payment_status", "status").toLowerCase())) continue

      const verifiedTransactionId = readText(data, "trx_id", "trxId")
      if (transactionId && verifiedTransactionId !== transactionId) continue

      const amount = Number(data.trx_amount ?? data.payment_amount ?? data.request_amount)
      if (!Number.isSafeInteger(amount) || amount < 10 || amount > 9_000_000) continue

      return { amount, transactionId: verifiedTransactionId || transactionId }
    } catch {
      continue
    }
  }

  return null
}

async function creditVerifiedPayment(invoiceNumber: string, amount: number): Promise<"credited" | "duplicate" | "user-not-found"> {
  const phoneCandidates = readPhoneCandidates(invoiceNumber)
  if (!phoneCandidates.length) return "user-not-found"

  const { client, db } = await connectToDatabase()
  const users = db.collection<AppUserDocument>("appUsers")
  const transactions = db.collection<TransactionDocument>("transactions")
  const paymentId = `PAYSTATION-${invoiceNumber}`
  const session = client.startSession()

  try {
    return await session.withTransaction(async () => {
      const existing = await transactions.findOne({ _id: paymentId }, { session })
      if (existing) return "duplicate"

      const user = await users.findOne({ phoneNumber: { $in: phoneCandidates } }, { session })
      if (!user) return "user-not-found"

      const balanceBefore = toBigInt(user.balance)
      const amountBigInt = BigInt(amount)
      const now = new Date()

      await transactions.insertOne({
        _id: paymentId,
        id: paymentId,
        userid: user.id,
        phonenumber: user.phoneNumber,
        amount: toLong(amountBigInt),
        balanceBefore: toLong(balanceBefore),
        balanceAfter: toLong(balanceBefore + amountBigInt),
        type: "add_money",
        status: "completed",
        description: `PayStation wallet top-up ${invoiceNumber}`,
        createdAt: now,
      }, { session })

      const updated = await adjustUserBalance(user.phoneNumber, amountBigInt, session)
      if (!updated) throw new Error("PayStation wallet update failed")

      return "credited"
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } })
  } catch (error) {
    const existing = await transactions.findOne({ _id: paymentId }).catch(() => null)
    if (existing) return "duplicate"
    throw error
  } finally {
    await session.endSession()
  }
}

async function settlePayment(input: {
  invoiceNumber: string
  transactionId: string
  reportedAmount?: number
  reportedStatus?: string
  isIpn: boolean
}): Promise<SettlementResult> {
  const { invoiceNumber, transactionId } = input
  if (!invoiceNumber || invoiceNumber.length > 120 || !readPhoneCandidates(invoiceNumber).length) {
    return { success: false, status: 400, message: "Invalid invoice number" }
  }
  if (input.isIpn && (!transactionId || input.reportedAmount === undefined || !Number.isSafeInteger(input.reportedAmount) || input.reportedAmount < 10 || input.reportedAmount > 9_000_000 || !input.reportedStatus)) {
    return { success: false, status: 400, message: "Required IPN fields are missing" }
  }
  if (input.isIpn && input.reportedStatus?.toLowerCase() !== "success") {
    return { success: false, status: 422, message: "IPN is not a successful payment" }
  }

  const verified = await verifyWithPayStation(invoiceNumber, transactionId, !input.isIpn)
  if (!verified) return { success: false, status: 503, message: "Payment verification is temporarily unavailable" }
  if (input.reportedAmount !== undefined && verified.amount !== input.reportedAmount) {
    return { success: false, status: 422, message: "IPN amount did not match the verified payment" }
  }

  const outcome = await creditVerifiedPayment(invoiceNumber, verified.amount)
  if (outcome === "user-not-found") return { success: false, status: 404, message: "Wallet account was not found" }
  return { success: true, amount: verified.amount, duplicate: outcome === "duplicate" }
}

function redirectToWallet(request: Request, result: SettlementResult, invoiceNumber: string) {
  const origin = new URL(request.url).origin
  const payment = result.success ? "success" : result.status === 503 ? "pending" : "failed"
  const destination = new URL("/add-money", origin)
  destination.searchParams.set("payment", payment)
  if (invoiceNumber) destination.searchParams.set("invoice", invoiceNumber)
  if (result.success) destination.searchParams.set("amount", String(result.amount))
  return NextResponse.redirect(destination)
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const invoiceNumber = url.searchParams.get("invoice_number") || url.searchParams.get("invoice") || ""
  const transactionId = url.searchParams.get("trx_id") || url.searchParams.get("trxId") || ""
  const amountText = url.searchParams.get("trx_amount") || url.searchParams.get("payment_amount") || url.searchParams.get("amount")
  const reportedAmount = amountText === null ? undefined : Number(amountText)
  const result = await settlePayment({
    invoiceNumber,
    transactionId,
    reportedAmount,
    reportedStatus: url.searchParams.get("trx_status") || url.searchParams.get("status") || undefined,
    isIpn: false,
  })
  return redirectToWallet(request, result, invoiceNumber)
}

export async function POST(request: Request) {
  try {
    const body = await request.text()
    const contentType = request.headers.get("content-type") || ""
    let payload: JsonRecord

    if (contentType.includes("application/json")) {
      const parsed: unknown = JSON.parse(body)
      if (!isRecord(parsed)) return NextResponse.json({ status: "error" }, { status: 400 })
      payload = parsed
    } else {
      payload = Object.fromEntries(new URLSearchParams(body).entries())
    }

    const invoiceNumber = readText(payload, "invoice_number", "invoiceNumber")
    const transactionId = readText(payload, "trx_id", "trxId")
    const reportedStatus = readText(payload, "trx_status", "status")
    const amount = Number(payload.trx_amount)
    const result = await settlePayment({ invoiceNumber, transactionId, reportedAmount: amount, reportedStatus, isIpn: true })

    if (!result.success) {
      return NextResponse.json({ status: "error", message: result.message }, { status: result.status })
    }

    return NextResponse.json({ status: "success" }, { status: 200 })
  } catch (error) {
    console.error("[v0] PayStation IPN processing failed", error instanceof Error ? error.message : "unknown error")
    return NextResponse.json({ status: "error" }, { status: 503 })
  }
}

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
