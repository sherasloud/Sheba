import { NextResponse } from "next/server"

// Temporarily disabled. This route accepted a phone, amount and operator with no
// authentication and no wallet check, so anyone could spend the provider balance.
// Re-enable only after it verifies the user's PIN and debits their balance, like
// processRechargeAction does.
export async function POST() {
  return NextResponse.json(
    { success: false, error: "This recharge endpoint is currently disabled." },
    { status: 503 },
  )
}
