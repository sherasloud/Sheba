import "server-only"

// Success TopUp API client (server-side only).
// Docs: https://successtopup.com/recharge-api-documentation
// Every endpoint is POST with a JSON body. Credentials go in the body, never in the URL.
//
// Required env vars (server only, never NEXT_PUBLIC_):
//   SUCCESSTOPUP_KEY     public API key   (or SUCCESS_API_KEY)
//   SUCCESSTOPUP_SECRET  secret key      (or SUCCESS_SECRET)
// Optional:
//   SUCCESSTOPUP_SANDBOX=true   use the sandbox URL (fake balance, no real recharge)
//   SUCCESSTOPUP_BASE_URL       override the base URL entirely

const LIVE_BASE_URL = "https://api.successtopup.com/api"
const SANDBOX_BASE_URL = "https://api.successtopup.com/sandbox/api"

export type SuccessTopUpCallResult = {
  ok: boolean
  status: number
  data: any
}

// Operator display names used in the app -> Success TopUp operator codes.
export const SUCCESSTOPUP_OPERATOR_CODES: Record<string, string> = {
  Grameenphone: "GP",
  Banglalink: "BL",
  Robi: "RB",
  Airtel: "AT",
  Teletalk: "TT",
  Skitto: "SK",
}

function getBaseUrl(): string {
  const override = process.env.SUCCESSTOPUP_BASE_URL?.trim()
  if (override) return override.replace(/\/+$/, "")
  return process.env.SUCCESSTOPUP_SANDBOX === "true" ? SANDBOX_BASE_URL : LIVE_BASE_URL
}

function getCredentials() {
  // Accept both the documented names and the names already set in Vercel.
  const successtopup_key = process.env.SUCCESSTOPUP_KEY || process.env.SUCCESS_API_KEY
  const successtopup_secret = process.env.SUCCESSTOPUP_SECRET || process.env.SUCCESS_SECRET
  if (!successtopup_key || !successtopup_secret) {
    throw new Error("Success TopUp credentials are not configured (SUCCESSTOPUP_KEY/SECRET or SUCCESS_API_KEY/SECRET).")
  }
  return { successtopup_key, successtopup_secret }
}

/**
 * POST a JSON body to a Success TopUp endpoint, adding the credentials to the body.
 * `path` is relative to the base URL, e.g. "/recharge" or "/balance".
 */
export async function callSuccessTopUp(
  path: string,
  body: Record<string, unknown> = {},
  timeoutMs = 30_000,
): Promise<SuccessTopUpCallResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(`${getBaseUrl()}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, ...getCredentials() }),
      signal: controller.signal,
      cache: "no-store",
    })

    const text = await response.text()
    let data: any
    try {
      data = text ? JSON.parse(text) : {}
    } catch {
      data = { result: false, message: "Invalid response from Success TopUp" }
    }

    return { ok: response.ok, status: response.status, data }
  } finally {
    clearTimeout(timer)
  }
}

export type MobileRechargeInput = {
  number: string // 11-digit number starting with 01
  operatorCode: string // GP, BL, RB, AT, TT, SK, BT, RY
  amount: number // Taka, minimum 9
  type: "prepaid" | "postpaid"
  trxid: string // unique per request (idempotency)
  packageId?: string
}

export function mobileRecharge(input: MobileRechargeInput) {
  const body: Record<string, unknown> = {
    number: input.number,
    type: input.type,
    operator: input.operatorCode,
    amount: input.amount,
    trxid: input.trxid,
  }
  if (input.packageId) body.package_id = input.packageId
  return callSuccessTopUp("/recharge", body)
}

export function getTransactionStatus(trxid: string) {
  return callSuccessTopUp("/status", { trxid })
}

export function getBalance() {
  return callSuccessTopUp("/balance")
}

export function getDrives(operatorCode?: string, type?: "regular" | "drive") {
  const body: Record<string, unknown> = {}
  if (operatorCode) body.operator = operatorCode
  if (type) body.type = type
  return callSuccessTopUp("/drives", body)
}
