const API_BASE_URL = "https://api.successtopup.com/api"
const SUCCESS_TOP_UP_KEY = process.env.SUCCESS_TOP_UP_API || ""
const SUCCESS_TOP_UP_SECRET = process.env.SUCCESS_TOP_UP_SECRET || ""
// Operator code mapping
const OPERATOR_CODE_MAP: Record<string, string> = {
  Grameenphone: "GP",
  Robi: "RB",
  Banglalink: "BL",
  Airtel: "AT",
  Teletalk: "TT",
  Skitto: "GP", // Skitto uses GP network
}

// Types
export type RechargeRequest = {
  operator: string
  phoneNumber: string
  amount: number
  type: string // 'prepaid' or 'postpaid'
  reference: string // Unique internal transaction ID
}

export type RechargeResponse = {
  success: boolean
  transactionId?: string
  message: string
  status: string
  timestamp: string
  operatorReference?: string
}

/**
 * Process mobile airtime recharge with Success TopUp.
 */
export async function processRecharge(data: RechargeRequest): Promise<RechargeResponse> {
  const timestamp = new Date().toISOString()
  const fail = (message: string, status: string): RechargeResponse => ({
    success: false,
    message,
    status,
    timestamp,
  })

  if (!SUCCESS_TOP_UP_KEY || !SUCCESS_TOP_UP_SECRET) {
    return fail("Recharge provider is not configured. Please contact support.", "configuration_error")
  }

  const phoneNumber = data.phoneNumber.replace(/[\s-]/g, "")
  if (!/^01[3-9]\d{8}$/.test(phoneNumber)) {
    return fail("Enter a valid 11-digit Bangladesh mobile number.", "invalid_phone")
  }
  if (!Number.isSafeInteger(data.amount) || data.amount < 10 || data.amount > 5000) {
    return fail("Recharge amount must be between Tk10 and Tk5000.", "invalid_amount")
  }

  const operatorCode = OPERATOR_CODE_MAP[data.operator.trim()]
  if (!operatorCode || !["GP", "RB", "BL", "AT", "TT"].includes(operatorCode)) {
    return fail("Select a supported mobile operator.", "invalid_operator")
  }

  const normalizedType = data.type.trim().toLowerCase()
  if (normalizedType !== "prepaid" && normalizedType !== "postpaid") {
    return fail("Success TopUp currently supports prepaid and postpaid airtime recharges only.", "unsupported_type")
  }

  if (!data.reference || !/^[a-zA-Z0-9_-]{8,100}$/.test(data.reference)) {
    return fail("A valid transaction reference is required.", "invalid_reference")
  }

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 30000)

  try {
    const response = await fetch(`${API_BASE_URL}/recharge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        number: phoneNumber,
        type: normalizedType,
        operator: operatorCode,
        amount: data.amount,
        trxid: data.reference,
        successtopup_key: SUCCESS_TOP_UP_KEY,
        successtopup_secret: SUCCESS_TOP_UP_SECRET,
      }),
      signal: controller.signal,
      cache: "no-store",
    })

    const responseData = await response.json().catch(() => null)
    const responseStatus = String(responseData?.status ?? responseData?.data?.status ?? "").toLowerCase()
    const message = typeof responseData?.message === "string" ? responseData.message : ""

    if (responseStatus === "success" || responseStatus === "completed") {
      return {
        success: true,
        transactionId: data.reference,
        message: message || "Recharge successful.",
        status: "completed",
        timestamp: new Date().toISOString(),
        operatorReference: responseData?.operatorReference ?? responseData?.data?.operatorReference,
      }
    }

    if (responseStatus === "cancel" || responseStatus === "cancelled" || responseStatus === "failed") {
      return fail(message || "Recharge was declined by the provider.", "failed")
    }

    if (response.status >= 400 && response.status < 500) {
      return fail(message || "The provider rejected the recharge request.", "failed")
    }

    return {
      success: true,
      transactionId: data.reference,
      message: message || "Recharge is still processing. Do not retry this transaction yet.",
      status: "pending",
      timestamp: new Date().toISOString(),
    }
  } catch (error) {
    return {
      success: true,
      transactionId: data.reference,
      message: error instanceof Error && error.name === "AbortError"
        ? "Provider response timed out. Recharge status is pending; do not retry this transaction yet."
        : "Provider response could not be confirmed. Recharge status is pending; do not retry this transaction yet.",
      status: "pending",
      timestamp: new Date().toISOString(),
    }
  } finally {
    clearTimeout(timeoutId)
  }
}

/**
 * Check recharge status
 */
export async function checkRechargeStatus(transactionId: string): Promise<RechargeResponse> {
  try {
    if (!SUCCESS_TOP_UP_KEY || !SUCCESS_TOP_UP_SECRET) {
      return {
        success: false,
        transactionId,
        message: "Recharge provider is not configured.",
        status: "configuration_error",
        timestamp: new Date().toISOString(),
      }
    }

    const response = await fetch(`${API_BASE_URL}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        trxid: transactionId,
        successtopup_key: SUCCESS_TOP_UP_KEY,
        successtopup_secret: SUCCESS_TOP_UP_SECRET,
      }),
      cache: "no-store",
    })

    if (!response.ok) {
      throw new Error("Failed to check recharge status")
    }

    const responseData = await response.json()
    const status = String(responseData?.status ?? responseData?.data?.status ?? "processing").toLowerCase()
    return {
      success: status === "success" || status === "completed",
      transactionId,
      message: responseData?.message || `Recharge status: ${status}`,
      status: ["cancel", "cancelled", "failed"].includes(status) ? "failed" : status,
      timestamp: new Date().toISOString(),
    }
  } catch (error) {
    console.error("Error checking recharge status:", error)
    throw error
  }
}

export const rechargeService = {
  processRecharge,
  checkRechargeStatus,
}
