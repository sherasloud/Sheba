"use server"

import { Long } from "mongodb"
import { checkRechargeStatus, rechargeService } from "@/lib/api/recharge-service"
import {
  adjustUserBalance,
  appUsersCollection,
  toLong,
  toSafeNumber,
  transactionsCollection,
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

// The app's account, PIN, balance and transaction history live in MongoDB (same as verify-pin,
// get-transactions and send-money), so recharge uses the same ledger.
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

    const users = await appUsersCollection()
    const txs = await transactionsCollection()

    const account = await users.findOne({ phoneNumber: accountPhone })
    if (!account || !account.pin || String(account.pin) !== formData.pin) {
      return { success: false, error: "Account or PIN could not be verified." }
    }

    const existing = await txs.findOne({ _id: reference })
    if (existing) {
      if (existing.userid !== account.id) return { success: false, error: "Transaction reference is unavailable." }
      if (existing.status === "failed") return { success: false, error: "This transaction was already declined." }
      const completed = existing.status === "completed"
      return {
        success: true,
        data: {
          transactionId: reference,
          status: completed ? "completed" : "pending",
          message: completed ? "Recharge already completed." : "Recharge is already processing. Do not retry it.",
          timestamp: new Date().toISOString(),
          balance: toSafeNumber(account.balance),
        },
      }
    }

    const balanceBefore = toSafeNumber(account.balance)
    if (balanceBefore < amount) {
      return { success: false, error: "Insufficient Sheba balance." }
    }

    // The transaction _id is unique, so the same reference can never be debited twice.
    try {
      await txs.insertOne({
        _id: reference,
        id: reference,
        userid: account.id,
        phonenumber: accountPhone,
        type: "recharge",
        amount: toLong(amount),
        balanceBefore: toLong(balanceBefore),
        balanceAfter: toLong(balanceBefore - amount),
        status: "pending",
        description: `${operator} mobile recharge for ${targetPhone}`,
        createdAt: new Date(),
      })
    } catch (error) {
      if ((error as { code?: number })?.code === 11000) {
        return { success: false, error: "Transaction reference is unavailable." }
      }
      throw error
    }

    // Conditional debit: only succeeds while the balance still covers the amount.
    const debited = await users.updateOne(
      { _id: account._id, balance: { $gte: toLong(amount) } },
      [
        {
          $set: {
            balance: { $add: [{ $ifNull: ['$balance', Long.ZERO] }, toLong(-amount)] },
            updatedAt: new Date(),
          },
        },
      ],
    )
    if (debited.matchedCount !== 1) {
      await txs.deleteOne({ _id: reference, status: "pending" })
      return { success: false, error: "Insufficient Sheba balance." }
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
      const marked = await txs.updateOne({ _id: reference, status: "pending" }, { $set: { status: "failed" } })
      if (marked.matchedCount === 1) {
        await adjustUserBalance(accountPhone, amount)
      }
      return { success: false, error: result.message || "Recharge failed; your Sheba balance was restored." }
    }

    const finalStatus = result.status === "pending" ? "pending" : "completed"
    await txs.updateOne({ _id: reference, status: "pending" }, { $set: { status: finalStatus } })

    const updated = await users.findOne({ _id: account._id })
    return {
      success: true,
      data: {
        transactionId: result.transactionId ?? reference,
        status: finalStatus,
        message: result.message,
        timestamp: result.timestamp,
        balance: toSafeNumber(updated?.balance),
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

    const users = await appUsersCollection()
    const txs = await transactionsCollection()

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
      const marked = await txs.updateOne(
        { _id: reference, userid: account.id, status: "pending" },
        { $set: { status: "failed" } },
      )
      if (marked.matchedCount !== 1) {
        const current = await txs.findOne({ _id: reference, userid: account.id })
        return { success: true, data: { status: current?.status ?? "pending", message: "Transaction status was updated elsewhere." } }
      }
      await adjustUserBalance(userId, toSafeNumber(transaction.amount))
      const updated = await users.findOne({ _id: account._id })
      return {
        success: true,
        data: {
          status: "failed",
          message: "Provider declined the recharge. Your wallet balance has been restored.",
          balance: toSafeNumber(updated?.balance),
        },
      }
    }

    if (status === "completed") {
      await txs.updateOne(
        { _id: reference, userid: account.id, status: "pending" },
        { $set: { status: "completed" } },
      )
    }

    return { success: true, data: { status, message: providerResult.message } }
  } catch (error) {
    console.error("[v0] Recharge status check error:", error)
    return { success: false, error: "Unable to check recharge status right now." }
  }
}
