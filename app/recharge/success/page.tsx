"use client"

import { useEffect, useState } from "react"
import { Check, CheckCircle, Clock3, XCircle, ArrowLeft, Home, Share2 } from "lucide-react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { realNotificationSystem } from "@/lib/real-notification-system"
import { checkRechargeStatusAction } from "@/app/actions/recharge"

export default function RechargeSuccessPage() {
  const searchParams = useSearchParams()
  const [transactionData, setTransactionData] = useState<any>(null)
  const [accountPhone, setAccountPhone] = useState("")
  const [statusPin, setStatusPin] = useState("")
  const [statusError, setStatusError] = useState("")
  const [statusMessage, setStatusMessage] = useState("")
  const [checkingStatus, setCheckingStatus] = useState(false)

  useEffect(() => {
    // Get transaction data from URL params
    const amount = searchParams.get("amount")
    const operator = searchParams.get("operator")
    const phoneNumber = searchParams.get("phone")
    const transactionId = searchParams.get("txnId") || `RECH${Date.now()}`
    const statusParam = searchParams.get("status")
    const status = statusParam === "pending" || statusParam === "failed" ? statusParam : "completed"

    if (amount && operator && phoneNumber) {
      const data = {
        amount: Number.parseInt(amount),
        operator,
        phoneNumber,
        transactionId,
        date: new Date().toLocaleDateString(),
        time: new Date().toLocaleTimeString(),
        status,
      }
      setTransactionData(data)

      const userPhoneNumber = localStorage.getItem("phoneNumber")
      if (!userPhoneNumber) {
        setStatusError("Sign in with the account that made this recharge to check its status.")
        return
      }
      setAccountPhone(userPhoneNumber)

      const rechargeAmount = Number.parseInt(amount)
      const newBalance = Number(searchParams.get("newBalance"))

      if (status === "completed") {
        realNotificationSystem.triggerRechargeNotification(rechargeAmount, operator)
      }

      window.dispatchEvent(
        new CustomEvent("balanceUpdated", {
          detail: { newBalance },
        }),
      )

      const newTransaction = {
        id: Date.now().toString(),
        transactionId,
        type: "Recharge", // Changed from "mobile-recharge" to "Recharge"
        amount: -rechargeAmount, // Negative amount for deduction
        to: phoneNumber,
        operator, // Include operator so inbox can show operator logo
        date: new Date().toISOString().split("T")[0],
        time: new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }),
        status,
        description: `Mobile Recharge - ${operator}`,
      }

      // Update localStorage transactions
      const existingTransactions = JSON.parse(localStorage.getItem("transactions") || "[]")
      const transactionHistory = Array.isArray(existingTransactions) ? existingTransactions : []
      const updatedTransactions = [newTransaction, ...transactionHistory.filter((entry: any) => entry.transactionId !== transactionId)]
      localStorage.setItem("transactions", JSON.stringify(updatedTransactions))

      console.log("[v0] Transaction added to history:", newTransaction)

      // Dispatch custom event for real-time updates
      window.dispatchEvent(
        new CustomEvent("newTransaction", {
          detail: newTransaction,
        }),
      )
    }
  }, [searchParams])

  async function handleCheckStatus() {
    setStatusError("")
    setStatusMessage("")
    setCheckingStatus(true)

    try {
      const result = await checkRechargeStatusAction({
        reference: transactionData.transactionId,
        userId: accountPhone,
        pin: statusPin,
      })

      if (!result.success) {
        setStatusError(result.error)
        return
      }

      const nextStatus = result.data.status === "completed" || result.data.status === "failed"
        ? result.data.status
        : "pending"
      setTransactionData((current: any) => ({ ...current, status: nextStatus }))
      setStatusMessage(result.data.message || "Recharge is still processing.")
      setStatusPin("")

      const updateHistory = (key: string, idKey: string) => {
        const entries = JSON.parse(localStorage.getItem(key) || "[]")
        if (!Array.isArray(entries)) return
        localStorage.setItem(key, JSON.stringify(entries.map((entry: any) => (
          entry[idKey] === transactionData.transactionId ? { ...entry, status: nextStatus } : entry
        ))))
      }
      updateHistory("transactions", "transactionId")
      updateHistory(`transactions_${accountPhone}`, "id")

      if (typeof result.data.balance === "number") {
        localStorage.setItem(`userBalance_${accountPhone}`, String(result.data.balance))
        window.dispatchEvent(new CustomEvent("balanceUpdated", { detail: { newBalance: result.data.balance } }))
      }
      if (nextStatus === "completed") {
        realNotificationSystem.triggerRechargeNotification(transactionData.amount, transactionData.operator)
      }
    } catch {
      setStatusError("Unable to check recharge status right now.")
    } finally {
      setCheckingStatus(false)
    }
  }

  if (!transactionData) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">Loading...</div>
      </div>
    )
  }

  const isPending = transactionData.status === "pending"
  const isFailed = transactionData.status === "failed"
  const heading = isPending ? "প্রক্রিয়াধীন" : isFailed ? "ব্যর্থ হয়েছে" : "সফল হয়েছে!"
  const subText = isPending
    ? "রিচার্জ এখনও প্রক্রিয়াধীন। অপারেটরের নিশ্চিতকরণ না আসা পর্যন্ত আবার জমা দেবেন না।"
    : isFailed
      ? "অপারেটর এই রিচার্জ বাতিল করেছে, আপনার ওয়ালেটে টাকা ফেরত দেওয়া হয়েছে।"
      : "আপনার মোবাইল রিচার্জ সফলভাবে সম্পন্ন হয়েছে।"
  const iconColor = isPending ? "text-[#38afe8]" : isFailed ? "text-red-500" : "text-[#38afe8]"
  const amountColor = isFailed ? "text-[#10b981]" : "text-[#38afe8]"

  return (
    <div className="flex min-h-[100dvh] flex-col bg-white text-[#38afe8]">
      <main className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
        <div className="mb-7 flex h-24 w-24 items-center justify-center rounded-full bg-[#e8f7fd]">
          {isPending ? (
            <Clock3 size={56} strokeWidth={2.5} className={iconColor} aria-hidden="true" />
          ) : isFailed ? (
            <XCircle size={56} strokeWidth={2.5} className={iconColor} aria-hidden="true" />
          ) : (
            <Check size={56} strokeWidth={2.5} className={iconColor} aria-hidden="true" />
          )}
        </div>
        <p className="mb-3 text-2xl font-normal tracking-tight sm:text-4xl">Sheba</p>
        <h1 className="mb-3 text-4xl font-normal tracking-tight sm:text-6xl">Recharge</h1>
        <p className="mb-6 text-2xl font-normal sm:text-4xl">{heading}</p>
        <p className="mb-8 max-w-sm text-base text-[#6b7280]">{subText}</p>

        <div className="mb-10 flex flex-col items-center gap-2">
          <span className="text-2xl font-normal sm:text-4xl">Amount</span>
          <span className={`text-5xl font-normal tracking-tight sm:text-7xl ${amountColor}`}>
            {isFailed ? "+" : ""}{transactionData.amount.toLocaleString("en-US")} ৳
          </span>
          <span className="mt-2 text-xl font-normal sm:text-2xl">{transactionData.operator} · {transactionData.phoneNumber}</span>
          <span className="mt-1 text-sm text-[#6b7280]">Transaction ID: {transactionData.transactionId}</span>
        </div>

        {isPending && (
          <section className="mb-8 w-full max-w-sm rounded-lg border border-[#bfe6fb] bg-[#f0f9ff] p-5 text-left" aria-labelledby="status-check-heading">
            <h2 id="status-check-heading" className="mb-2 font-semibold text-[#10141c]">স্ট্যাটাস যাচাই করুন</h2>
            <p className="mb-4 text-sm text-[#6b7280]">আপনার PIN আবার দিন। PIN শুধু যাচাইয়ের জন্য সার্ভারে যাবে।</p>
            <label htmlFor="status-pin" className="mb-2 block text-sm font-medium text-[#374151]">6-digit PIN</label>
            <input
              id="status-pin"
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              maxLength={6}
              value={statusPin}
              onChange={(event) => setStatusPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
              className="mb-3 w-full rounded-lg border border-gray-300 bg-white px-4 py-3"
              aria-describedby={statusError ? "status-check-error" : undefined}
            />
            {statusError && <p id="status-check-error" role="alert" className="mb-3 text-sm text-red-600">{statusError}</p>}
            {statusMessage && <p role="status" className="mb-3 text-sm text-[#374151]">{statusMessage}</p>}
            <button
              type="button"
              onClick={() => void handleCheckStatus()}
              disabled={!accountPhone || statusPin.length < 4 || checkingStatus}
              className="w-full rounded-lg bg-[#38afe8] px-4 py-3 font-medium text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              {checkingStatus ? "যাচাই হচ্ছে…" : "স্ট্যাটাস যাচাই করুন"}
            </button>
          </section>
        )}

        <Link href="/" className="w-full max-w-sm rounded-lg bg-[#38afe8] px-6 py-3 font-medium text-white">
          Done
        </Link>
        {!isPending && (
          <Link href="/recharge" className="mt-4 w-full max-w-sm rounded-lg border border-[#38afe8] px-6 py-3 font-medium text-[#38afe8]">
            আবার রিচার্জ করুন
          </Link>
        )}
      </main>
    </div>
  )
}

