"use server"

import { checkRechargeStatus, rechargeService } from "@/lib/api/recharge-service"
import { connectToDatabase } from "@/lib/db/mongodb"
import {
  toBigInt,
  toLong,
  toSafeNumber,
  type AppUserDocument,
  type TransactionDocument,
} from "@/lib/db/mongo-repositories"

type ProcessRechargeActionResult =
  | { success: false; error: string }
  | {
      success: true
      data: {
        transactionId: string
        status: string
        message: string
        timestamp: string
        balance?: number
        operatorReference?: string
      }
    }

type CheckRechargeStatusActionResult =
  | { success: false; error: string }
  | { success: true; data: { status: string; message?: string; balance?: number } }

type ReserveOutcome =
  | { kind: "error"; error: string }
  | { kind: "replay"; status: string; balance: number }
  | { kind: "reserved"; balance: number }

const WRITE_CONFLICT = "WRITE_CONFLICT"

// Debiting the wallet and recording the pending transaction happen in one MongoDB transaction,
// so either both are saved or neither is. The account, PIN, balance and history live in MongoDB,
// the same ledger used by verify-pin, get-transactions (Inbox) and send-money.
async function reserveRecharge(input: {
  phone: string
  pin: string
  reference: string
  amount: number
  description: string
}): Promise<ReserveOutcome> {
  const { client, db } = await connectToDatabase()
  const session = client.startSession()
  try {
    const outcome = await session.withTransaction(async (): Promise<ReserveOutcome> => {
      const users = db.collection<AppUserDocument>("appUsers")
      const txs = db.collection<TransactionDocument>("transactions")

      const account = await users.findOne({ phoneNumber: input.phone }, { session })
      if (!account || !account.pin || String(account.pin) !== input.pin) {
        return { kind: "error", error: "Account or PIN could not be verified." }
      }

      const prior = await txs.findOne({ _id: input.reference }, { session })
      if (prior) {
        if (prior.userid !== account.id) return { kind: "error", error: "Transaction reference is unavailable." }
        return { kind: "replay", status: prior.status ?? "pending", balance: toSafeNumber(account.balance) }
      }

      const before = toBigInt(account.balance)
      const amount = BigInt(input.amount)
      if (before < amount) return { kind: "error", error: "Insufficient Sheba balance." }
      const after = before - amount

      await txs.insertOne(
        {
          _id: input.reference,
          id: input.reference,
          userid: account.id,
          phonenumber: input.phone,
          type: "recharge",
          amount: toLong(amount),
          balanceBefore: toLong(before),
          balanceAfter: toLong(after),
          status: "pending",
          description: input.description,
          createdAt: new Date(),
        },
        { session },
      )

      // Optimistic check: the update only applies if the balance is still the value we read.
      const debit = await users.updateOne(
        { _id: account._id, balance: account.balance ?? null },
        { $set: { balance: toLong(after), updatedAt: new Date() } },
        { session },
      )
      if (debit.matchedCount !== 1) throw new Error(WRITE_CONFLICT)

      return { kind: "reserved", balance: Number(after) }
    })
    return outcome ?? { kind: "error", error: "Recharge could not be started. Please try again." }
  } catch (error) {
    if (error instanceof Error && error.message === WRITE_CONFLICT) {
      return { kind: "error", error: "Balance changed while processing. Please try again." }
    }
    throw error
  } finally {
    await session.endSession()
  }
}

// Marks a pending recharge as failed and credits the amount back, in one MongoDB transaction.
// Returns true only when this call performed the refund, so it can never be refunded twice.
async function refundRecharge(input: { phone: string; reference: string }): Promise<boolean> {
  const { client, db } = await connectToDatabase()
  const session = client.startSession()
  try {
    const refunded = await session.withTransaction(async (): Promise<boolean> => {
      const users = db.collection<AppUserDocument>("appUsers")
      const txs = db.collection<TransactionDocument>("transactions")

      const tx = await txs.findOne({ _id: input.reference }, { session })
      if (!tx || tx.status !== "pending") return false

      const account = await users.findOne({ phoneNumber: input.phone }, { session })
      if (!account) throw new Error("Account not found for refund")

      await txs.updateOne({ _id: input.reference, status: "pending" }, { $set: { status: "failed" } }, { session })
      await users.updateOne(
        { _id: account._id },
        { $set: { balance: toLong(toBigInt(account.balance) + toBigInt(tx.amount)), updatedAt: new Date() } },
        { session },
      )
      return true
    })
    return refunded === true
  } finally {
    await session.endSession()
  }
}

async function setRechargeStatus(reference: string, status: "pending" | "completed") {
  const { db } = await connectToDatabase()
  await db
    .collection<TransactionDocument>("transactions")
    .updateOne({ _id: reference, status: "pending" }, { $set: { status } })
}

export async function processRechargeAction(formData: {
  phoneNumber: string
  operator: string
  type: string
  amount: number
  pin: string
  userId: string
  reference: string
}): Promise<ProcessRechargeActionResult> {
  let walletReserved = false
  try {
    if (!formData || typeof formData !== "object") {
      return { success: false, error: "Invalid recharge request." }
    }

    const amount = Number(formData.amount)
    const accountPhone = typeof formData.userId === "string" ? formData.userId.trim() : ""
    const targetPhone = typeof formData.phoneNumber === "string" ? formData.phoneNumber.trim() : ""
    const operator = typeof formData.operator === "string" ? formData.operator.trim() : ""
    const type = typeof formData.type === "string" ? formData.type.trim().toLowerCase() : ""
    const reference = typeof formData.reference === "string" ? formData.reference.trim() : ""

    if (!Number.isSafeInteger(amount) || amount < 10 || amount > 5000) {
      return { success: false, error: "Recharge amount must be between Tk10 and Tk5000." }
    }
    if (!/^01[3-9]\d{8}$/.test(accountPhone) || !/^01[3-9]\d{8}$/.test(targetPhone)) {
      return { success: false, error: "Enter valid Bangladesh mobile numbers." }
    }
    if (!/^[a-zA-Z0-9_-]{8,100}$/.test(reference) || typeof formData.pin !== "string" || !/^\d{4,8}$/.test(formData.pin)) {
      return { success: false, error: "A valid PIN and transaction reference are required." }
    }
    if (!["Grameenphone", "Robi", "Banglalink", "Airtel", "Teletalk", "Skitto"].includes(operator)) {
      return { success: false, error: "Select a supported mobile operator." }
    }
    if (type !== "prepaid" && type !== "postpaid") {
      return { success: false, error: "Only prepaid and postpaid airtime recharges are available." }
    }

    const reserved = await reserveRecharge({
      phone: accountPhone,
      pin: formData.pin,
      reference,
      amount,
      description: `${operator} mobile recharge for ${targetPhone}`,
    })

    if (reserved.kind === "error") return { success: false, error: reserved.error }

    if (reserved.kind === "replay") {
      if (reserved.status === "failed") return { success: false, error: "This transaction was already declined." }
      const completed = reserved.status === "completed"
      return {
        success: true,
        data: {
          transactionId: reference,
          status: completed ? "completed" : "pending",
          message: completed ? "Recharge already completed." : "Recharge is already processing. Do not retry it.",
          timestamp: new Date().toISOString(),
          balance: reserved.balance,
        },
      }
    }

    walletReserved = true

    const result = await rechargeService.processRecharge({
      phoneNumber: formData.phoneNumber,
      operator: formData.operator,
      type: formData.type,
      amount,
      reference,
    })

    if (!result.success) {
      await refundRecharge({ phone: accountPhone, reference })
      return { success: false, error: result.message || "Recharge failed; your Sheba balance was restored." }
    }

    const finalStatus = result.status === "pending" ? "pending" : "completed"
    await setRechargeStatus(reference, finalStatus)

    return {
      success: true,
      data: {
        transactionId: result.transactionId ?? reference,
        status: finalStatus,
        message: result.message,
        timestamp: result.timestamp,
        balance: reserved.balance,
        operatorReference: result.operatorReference,
      },
    }
  } catch (error) {
    console.error("[v0] Server Action: Recharge error:", error)
    if (walletReserved) {
      return {
        success: true,
        data: {
          transactionId: formData.reference,
          status: "pending",
          message: "Recharge status could not be confirmed. Do not retry this transaction yet.",
          timestamp: new Date().toISOString(),
        },
      }
    }
    // Show only the error code (for example ECONNREFUSED or 42703) so the real cause is visible; no secrets or messages are included.
    const code = typeof (error as { code?: unknown })?.code === "string" ? String((error as { code: string }).code) : ""
    return { success: false, error: `Recharge could not be started. Please try again.${code ? ` (code: ${code})` : ""}` }
  }
}

export async function checkRechargeStatusAction(input: { reference: string; userId: string; pin: string }): Promise<CheckRechargeStatusActionResult> {
  try {
    const reference = typeof input?.reference === "string" ? input.reference.trim() : ""
    const userId = typeof input?.userId === "string" ? input.userId.trim() : ""
    const pin = typeof input?.pin === "string" ? input.pin : ""

    if (!/^[a-zA-Z0-9_-]{8,100}$/.test(reference) || !/^01[3-9]\d{8}$/.test(userId) || !/^\d{4,8}$/.test(pin)) {
      return { success: false, error: "Enter a valid PIN to check this transaction." }
    }

    const { db } = await connectToDatabase()
    const users = db.collection<AppUserDocument>("appUsers")
    const txs = db.collection<TransactionDocument>("transactions")

    const account = await users.findOne({ phoneNumber: userId })
    if (!account || !account.pin || String(account.pin) !== pin) {
      return { success: false, error: "Account or PIN could not be verified." }
    }

    const transaction = await txs.findOne({ _id: reference, userid: account.id, type: "recharge" })
    if (!transaction) return { success: false, error: "Recharge transaction not found." }

    if (transaction.status !== "pending") {
      const currentStatus = transaction.status ?? "unknown"
      return { success: true, data: { status: currentStatus, message: `Recharge status: ${currentStatus}.` } }
    }

    const providerResult = await checkRechargeStatus(reference)
    const status = providerResult.status === "failed"
      ? "failed"
      : providerResult.success || providerResult.status === "completed"
        ? "completed"
        : "pending"

    if (status === "failed") {
      await refundRecharge({ phone: userId, reference })
      const updated = await users.findOne({ _id: account._id })
      const latest = await txs.findOne({ _id: reference })
      return {
        success: true,
        data: {
          status: latest?.status ?? "failed",
          message: "Provider declined the recharge. Your wallet balance has been restored.",
          balance: toSafeNumber(updated?.balance),
        },
      }
    }

    if (status === "completed") {
      await setRechargeStatus(reference, "completed")
    }

    return { success: true, data: { status, message: providerResult.message } }
  } catch (error) {
    console.error("[v0] Recharge status check error:", error)
    return { success: false, error: "Unable to check recharge status right now." }
  }
}
