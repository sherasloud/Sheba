"use server"

import { checkRechargeStatus, rechargeService } from "@/lib/api/recharge-service"
import { db } from "@/lib/db"
import { appUsers, transactions } from "@/lib/db/schema"
import { and, eq, sql } from "drizzle-orm"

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

    const reservation = await db.transaction(async (tx) => {
      const account = (await tx.select().from(appUsers).where(and(
        eq(appUsers.phoneNumber, accountPhone),
        eq(appUsers.pin, formData.pin),
      )).limit(1))[0]

      if (!account) return { error: "Account or PIN could not be verified." as const }

      const balanceBefore = Number(account.balance ?? 0)
      const inserted = await tx.insert(transactions).values({
        id: reference,
        userid: account.id,
        phonenumber: accountPhone,
        amount,
        balanceBefore,
        balanceAfter: balanceBefore - amount,
        type: "recharge",
        status: "pending",
        description: `${formData.operator} mobile recharge for ${formData.phoneNumber}`,
      }).onConflictDoNothing().returning({ id: transactions.id })

      if (!inserted.length) {
        const existing = (await tx.select().from(transactions).where(eq(transactions.id, reference)).limit(1))[0]
        if (!existing || existing.userid !== account.id) return { error: "Transaction reference is unavailable." as const }
        return { replay: true as const, status: existing.status, balance: balanceBefore }
      }

      const debited = await tx.update(appUsers)
        .set({ balance: sql`${appUsers.balance} - ${amount}`, updatedAt: new Date() })
        .where(sql`${eq(appUsers.id, account.id)} AND COALESCE(${appUsers.balance}, 0) >= ${amount}`)
        .returning({ id: appUsers.id, balance: appUsers.balance })

      if (!debited.length) {
        await tx.delete(transactions).where(eq(transactions.id, reference))
        return { error: "Insufficient Sheba balance." as const }
      }

      return { userId: account.id, balance: Number(debited[0].balance ?? 0) }
    })

    if ("error" in reservation) return { success: false, error: reservation.error || "Recharge could not be started." }
    if ("replay" in reservation) {
      if (reservation.status === "failed") return { success: false, error: "This transaction was already declined." }
      return {
        success: true,
        data: {
          transactionId: reference,
          status: reservation.status === "completed" ? "completed" : "pending",
          message: reservation.status === "completed" ? "Recharge already completed." : "Recharge is already processing. Do not retry it.",
          timestamp: new Date().toISOString(),
          balance: reservation.balance,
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
      await db.transaction(async (tx) => {
        const failed = await tx.update(transactions)
          .set({ status: "failed" })
          .where(and(eq(transactions.id, reference), eq(transactions.userid, reservation.userId), eq(transactions.status, "pending")))
          .returning({ amount: transactions.amount })
        if (failed.length) {
          await tx.update(appUsers)
            .set({ balance: sql`${appUsers.balance} + ${amount}`, updatedAt: new Date() })
            .where(eq(appUsers.id, reservation.userId))
        }
      })
      return { success: false, error: result.message || "Recharge failed; your Sheba balance was restored." }
    }

    await db.update(transactions)
      .set({ status: result.status === "pending" ? "pending" : "completed" })
      .where(and(eq(transactions.id, reference), eq(transactions.userid, reservation.userId), eq(transactions.status, "pending")))

    return {
      success: true,
      data: {
        transactionId: result.transactionId ?? reference,
        status: result.status === "pending" ? "pending" : "completed",
        message: result.message,
        timestamp: result.timestamp,
        balance: reservation.balance,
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

    const account = (await db.select().from(appUsers).where(and(
      eq(appUsers.phoneNumber, userId),
      eq(appUsers.pin, pin),
    )).limit(1))[0]
    if (!account) return { success: false, error: "Account or PIN could not be verified." }

    const transaction = (await db.select().from(transactions).where(and(
      eq(transactions.id, reference),
      eq(transactions.userid, account.id),
      eq(transactions.type, "recharge"),
    )).limit(1))[0]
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
      const balance = await db.transaction(async (tx) => {
        const failed = await tx.update(transactions)
          .set({ status: "failed" })
          .where(and(
            eq(transactions.id, reference),
            eq(transactions.userid, account.id),
            eq(transactions.status, "pending"),
          ))
          .returning({ amount: transactions.amount })

        if (!failed.length) return null

        const updated = await tx.update(appUsers)
          .set({ balance: sql`${appUsers.balance} + ${Number(failed[0].amount)}`, updatedAt: new Date() })
          .where(eq(appUsers.id, account.id))
          .returning({ balance: appUsers.balance })
        return Number(updated[0]?.balance ?? 0)
      })

      if (balance === null) {
        const current = (await db.select({ status: transactions.status }).from(transactions).where(and(
          eq(transactions.id, reference),
          eq(transactions.userid, account.id),
        )).limit(1))[0]
        return { success: true, data: { status: current?.status ?? "pending", message: "Transaction status was updated elsewhere." } }
      }

      return {
        success: true,
        data: {
          status: "failed",
          message: "Provider declined the recharge. Your wallet balance has been restored.",
          balance,
        },
      }
    }

    if (status === "completed") {
      await db.update(transactions)
        .set({ status: "completed" })
        .where(and(
          eq(transactions.id, reference),
          eq(transactions.userid, account.id),
          eq(transactions.status, "pending"),
        ))
    }

    return { success: true, data: { status, message: providerResult.message } }
  } catch (error) {
    console.error("[v0] Recharge status check error:", error)
    return { success: false, error: "Unable to check recharge status right now." }
  }
}
