import "server-only"

import {
  getDrives,
  getTransactionStatus,
  mobileRecharge,
  SUCCESSTOPUP_OPERATOR_CODES,
} from "@/lib/api/successtopup"

// Types
export type RechargeRequest = {
  operator: string
  phoneNumber: string
  amount: number
  type: string // 'prepaid' or 'postpaid'
  packageId?: string // bundle / drive ID
  reference?: string // your internal reference ID
}

export type RechargeResponse = {
  success: boolean
  transactionId?: string
  message: string
  status: string
  timestamp: string
  operatorReference?: string
}

const BD_MOBILE_REGEX = /^01\d{9}$/

function failure(message: string, status: string): RechargeResponse {
  return { success: false, message, status, timestamp: new Date().toISOString() }
}

/**
 * Process a mobile recharge through Success TopUp.
 * The transaction ID we send is unique per request, so the provider can de-duplicate retries.
 */
export async function processRecharge(data: RechargeRequest): Promise<RechargeResponse> {
  try {
    const phone = (data.phoneNumber || "").trim()
    if (!BD_MOBILE_REGEX.test(phone)) {
      return failure("Enter a valid 11-digit mobile number starting with 01.", "invalid_number")
    }

    const amount = Math.trunc(Number(data.amount))
    if (!Number.isSafeInteger(amount) || amount < 9) {
      return failure("Recharge amount must be at least Tk9.", "invalid_amount")
    }

    const operatorCode = SUCCESSTOPUP_OPERATOR_CODES[(data.operator || "").trim()]
    if (!operatorCode) {
      return failure(`Unsupported operator: ${data.operator}.`, "invalid_operator")
    }

    // Skitto must be sent as prepaid, per the provider docs.
    const requestedType = (data.type || "prepaid").trim().toLowerCase()
    const type: "prepaid" | "postpaid" =
      operatorCode === "SK" || requestedType !== "postpaid" ? "prepaid" : "postpaid"

    const trxid = `SHEBA-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`

    const { ok, status, data: body } = await mobileRecharge({
      number: phone,
      operatorCode,
      amount,
      type,
      trxid,
      packageId: data.packageId,
    })

    if (status === 429) {
      return failure("Too many requests. Please wait a few minutes and try again.", "rate_limited")
    }
    if (status === 401 || status === 403) {
      return failure("Recharge service authentication failed. Please contact support.", "auth_error")
    }

    if (ok && body?.result === true) {
      return {
        success: true,
        transactionId: trxid,
        message: body.message || "Recharge successful. Your mobile will be recharged shortly.",
        status: "completed",
        timestamp: new Date().toISOString(),
      }
    }

    return failure(body?.message || "Recharge failed. Please try again.", "failed")
  } catch (error: any) {
    if (error?.name === "AbortError") {
      return failure("Request timeout. Please try again.", "timeout")
    }
    console.error("[recharge] processRecharge error:", error?.message ?? error)
    return failure("An unexpected error occurred. Please try again.", "error")
  }
}

/**
 * List available drives (bundles) for an operator.
 * `internet` maps to Success TopUp's `regular` packs, anything else to `drive` offers.
 */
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

/**
 * Check the status of a recharge by the trxid we sent.
 */
export async function checkRechargeStatus(transactionId: string): Promise<RechargeResponse> {
  try {
    const { ok, data } = await getTransactionStatus(transactionId)
    if (!ok || data?.result !== true) {
      return failure(data?.message || "Could not check recharge status.", "unknown")
    }

    const providerStatus = String(data.status || "").toLowerCase()
    const isSuccess = providerStatus === "success"
    const isPending = providerStatus === "processing" || providerStatus === "pending"

    return {
      success: isSuccess,
      transactionId,
      message: isSuccess ? "Recharge completed." : isPending ? "Recharge is still processing." : "Recharge not completed.",
      status: isSuccess ? "completed" : isPending ? "pending" : providerStatus || "unknown",
      timestamp: new Date().toISOString(),
    }
  } catch (error) {
    console.error("[recharge] checkRechargeStatus error:", error)
    throw error
  }
}

export const rechargeService = {
  processRecharge,
  getOperatorPackages,
  checkRechargeStatus,
}
