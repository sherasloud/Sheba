import { type NextRequest, NextResponse } from "next/server"
import { processRecharge } from "@/lib/api/recharge-service"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { phone, amount, operator, pin } = body

    if (!phone || !amount || !operator || !pin) {
      return NextResponse.json({ success: false, error: "Missing required fields" }, { status: 400 })
    }

    const result = await processRecharge({
      phoneNumber: String(phone),
      amount: Number(amount),
      operator: String(operator),
      type: "prepaid",
    })

    if (!result.success) {
      return NextResponse.json({ success: false, error: result.message }, { status: 400 })
    }

    return NextResponse.json({
      success: true,
      transactionId: result.transactionId,
      message: result.message,
    })
  } catch (error) {
    console.error("[recharge-now] error:", error)
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 })
  }
}
