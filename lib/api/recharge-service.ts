import "server-only"

import {
  getDrives,
  getTransactionStatus,
  mobileRecharge,
  SUCCESSTOPUP_OPERATOR_CODES,
} from "@/lib/api/successtopup"

export type RechargeRequest = {
  operator: string
  phoneNumber: string
  amount: number
  type: string
  packageId?: string
  reference?: string
}

export type RechargeResponse = {
  success: boolean
  transactionId?: string
  message: string
  status: string
  timestamp: string
  operatorReference?: string
}

const BD_MOBILE_REGEX = /^01[3-9]\d{8}$/

function failure(message: string, status: string): RechargeResponse {
  return { success: false, message, status, timestamp: new Date().toISOString() }
}

export async function processRecharge(data: RechargeRequest): Promise<RechargeResponse> {
  try {
    const phone = typeof data.phoneNumber === "string" ? data.phoneNumber.trim() : ""
    if (!BD_MOBILE_REGEX.test(phone)) {
      return failure("Enter a valid 11-digit mobile number starting with 01.", "invalid_number")
    }

    const amount = Number(data.amount)
    if (!Number.isSafeInteger(amount) || amount < 10 || amount > 5000) {
      return failure("Recharge amount must be between Tk10 and Tk5000.", "invalid_amount")
    }

    const operator = typeof data.operator === "string" ? data.operator.trim() : ""
    const operatorCode = SUCCESSTOPUP_OPERATOR_CODES[operator]
    if (!operatorCode) return failure("Select a supported mobile operator.", "invalid_operator")

    const requestedType = typeof data.type === "string" ? data.type.trim().toLowerCase() : ""
    if (requestedType !== "prepaid" && requestedType !== "postpaid") {
      return failure("Only prepaid and postpaid airtime recharges are available.", "unsupported_type")
    }
    if (!data.reference || !/^[a-zA-Z0-9_-]{8,100}$/.test(data.reference)) {
      return failure("A valid transaction reference is required.", "invalid_reference")
    }

    const type: "prepaid" | "postpaid" = operatorCode === "SK" ? "prepaid" : requestedType
    const { ok, status, data: body } = await mobileRecharge({
      number: phone,
      operatorCode,
      amount,
      type,
      trxid: data.reference,
      packageId: data.packageId,
    })

    if (status === 429) return failure("Too many requests. Please wait a few minutes and try again.", "rate_limited")
    if (status === 401 || status === 403) return failure("Recharge service authentication failed. Please contact support.", "auth_error")

    if (ok && body?.result === true) {
      const providerStatus = String(body.status || "").toLowerCase()
      const pending = providerStatus === "processing" || providerStatus === "pending"
      return {
        success: true,
        transactionId: data.reference,
        message: body.message || (pending ? "Recharge is still processing. Do not retry this transaction yet." : "Recharge successful."),
        status: pending ? "pending" : "completed",
        timestamp: new Date().toISOString(),
      }
    }
    return failure(body?.message || "Recharge failed. Please try again.", "failed")
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return failure("Request timeout. Please check the transaction status before retrying.", "timeout")
    }
    console.error("[recharge] processRecharge error:", error)
    return failure("Recharge service is unavailable. Please try again.", "error")
  }
}

export async function getOperatorPackages(operator: string, type = "internet"): Promise<any[]> {
  try {
    const operatorCode = SUCCESSTOPUP_OPERATOR_CODES[(operator || "").trim()]
    if (!operatorCode) return []
    const { ok, data } = await getDrives(operatorCode, type === "internet" ? "regular" : "drive")
    if (!ok || data?.result !== true || !Array.isArray(data.drives)) return []
    return data.drives
  } catch (error) {
    console.error("[recharge] getOperatorPackages error:", error)
    return []
  }
}

export async function checkRechargeStatus(transactionId: string): Promise<RechargeResponse> {
  try {
    const { ok, data } = await getTransactionStatus(transactionId)
    if (!ok || data?.result !== true) {
      return failure(data?.message || "Could not check recharge status.", "unknown")
    }
    const providerStatus = String(data.status || "").toLowerCase()
    const isSuccess = providerStatus === "success" || providerStatus === "completed"
    const isPending = providerStatus === "processing" || providerStatus === "pending"
    return {
      success: isSuccess,
      transactionId,
      message: isSuccess ? "Recharge completed." : isPending ? "Recharge is still processing." : "Recharge not completed.",
      status: isSuccess ? "completed" : isPending ? "pending" : ["cancel", "cancelled", "failed"].includes(providerStatus) ? "failed" : providerStatus || "unknown",
      timestamp: new Date().toISOString(),
    }
  } catch (error) {
    console.error("[recharge] checkRechargeStatus error:", error)
    throw error
  }
}

export const rechargeService = {
  processRecharge,
  checkRechargeStatus,
}
