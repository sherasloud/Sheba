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

  if (transactionData.status === "completed") {
    return (
      <div className="flex min-h-[100dvh] flex-col bg-white text-[#38afe8]">
        <main className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
          <div className="mb-7 flex h-24 w-24 items-center justify-center rounded-full bg-[#e8f7fd]">
            <Check size={56} strokeWidth={2.5} className="text-[#38afe8]" aria-hidden="true" />
          </div>
          <p className="mb-3 text-2xl font-normal tracking-tight sm:text-4xl">Sheba</p>
          <h1 className="mb-3 text-4xl font-normal tracking-tight sm:text-6xl">Recharge</h1>
          <p className="mb-12 text-2xl font-normal sm:text-4xl">সফল হয়েছে!</p>

          <div className="mb-10 flex flex-col items-center gap-2">
            <span className="text-2xl font-normal sm:text-4xl">Amount</span>
            <span className="text-5xl font-normal tracking-tight sm:text-7xl">{transactionData.amount.toLocaleString("en-US")} ৳</span>
            <span className="mt-2 text-xl font-normal sm:text-2xl">{transactionData.operator} · {transactionData.phoneNumber}</span>
          </div>

          <Link href="/" className="w-full max-w-sm rounded-lg bg-[#38afe8] px-6 py-3 font-medium text-white">
            Done
          </Link>
        </main>
      </div>
    )
  }

  return (
    <div className="flex flex-col min-h-screen bg-white">
      {/* Header */}
      <div className="bg-[#29a9eb] text-white p-4 flex items-center justify-between">
        <Link href="/" className="flex items-center">
          <ArrowLeft size={24} className="mr-2" />
          <span>Back to Home</span>
        </Link>
        <div className="text-lg font-medium">Recharge Status</div>
      </div>

      {/* Success Content */}
      <div className="flex-1 flex flex-col items-center justify-center p-6">
        <div className={`rounded-full p-6 mb-6 ${transactionData.status === "pending" ? "bg-blue-100" : transactionData.status === "failed" ? "bg-red-100" : "bg-green-100"}`}>
          {transactionData.status === "pending" ? (
            <Clock3 size={64} className="text-blue-600" aria-hidden="true" />
          ) : transactionData.status === "failed" ? (
            <XCircle size={64} className="text-red-600" aria-hidden="true" />
          ) : (
            <CheckCircle size={64} className="text-green-600" aria-hidden="true" />
          )}
        </div>

        <h1 className="text-2xl font-bold text-gray-800 mb-2">
          {transactionData.status === "pending" ? "Recharge Processing" : transactionData.status === "failed" ? "Recharge Failed" : "Recharge Successful!"}
        </h1>
        <p className="text-gray-600 text-center mb-8">
          {transactionData.status === "pending"
            ? "Your recharge is still processing. Don’t submit it again until the provider confirms its status."
            : transactionData.status === "failed"
              ? "The provider declined this recharge and your wallet balance has been restored."
              : "Your mobile recharge has been completed successfully"}
        </p>

        {/* Transaction Details */}
        <div className="w-full max-w-md bg-gray-50 rounded-lg p-6 mb-8">
          <h2 className="text-lg font-semibold mb-4">Transaction Details</h2>
          <div className="space-y-3">
            <div className="flex justify-between">
              <span className="text-gray-600">Amount:</span>
              <span className={`font-semibold ${transactionData.status === "failed" ? "text-green-600" : "text-red-600"}`}>
                {transactionData.status === "failed" ? "+" : "-"}Tk{transactionData.amount.toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Operator:</span>
              <span className="font-semibold">{transactionData.operator}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Phone Number:</span>
              <span className="font-semibold">{transactionData.phoneNumber}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Transaction ID:</span>
              <span className="font-semibold">{transactionData.transactionId}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Date & Time:</span>
              <span className="font-semibold">
                {transactionData.date} at {transactionData.time}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Status:</span>
              <span className={`font-semibold ${transactionData.status === "pending" ? "text-blue-600" : transactionData.status === "failed" ? "text-red-600" : "text-green-600"}`}>
                {transactionData.status === "pending" ? "Processing" : transactionData.status === "failed" ? "Failed · refunded" : "Completed"}
              </span>
            </div>
          </div>
        </div>

        {transactionData.status === "pending" && (
          <section className="w-full max-w-md rounded-lg border border-blue-200 bg-blue-50 p-5 mb-8" aria-labelledby="status-check-heading">
            <h2 id="status-check-heading" className="font-semibold text-gray-800 mb-2">Check provider status</h2>
            <p className="text-sm text-gray-600 mb-4">Re-enter your account PIN to safely refresh this transaction. Your PIN is only sent to the server for verification.</p>
            <label htmlFor="status-pin" className="block text-sm font-medium text-gray-700 mb-2">6-digit PIN</label>
            <input
              id="status-pin"
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              maxLength={6}
              value={statusPin}
              onChange={(event) => setStatusPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
              className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 mb-3"
              aria-describedby={statusError ? "status-check-error" : undefined}
            />
            {statusError && <p id="status-check-error" role="alert" className="text-sm text-red-700 mb-3">{statusError}</p>}
            {statusMessage && <p role="status" className="text-sm text-gray-700 mb-3">{statusMessage}</p>}
            <button
              type="button"
              onClick={() => void handleCheckStatus()}
              disabled={!accountPhone || statusPin.length < 4 || checkingStatus}
              className="w-full rounded-lg bg-[#29a9eb] px-4 py-3 font-medium text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              {checkingStatus ? "Checking…" : "Check status"}
            </button>
          </section>
        )}

        {/* Action Buttons */}
        <div className="w-full max-w-md space-y-4">
          <Link
            href="/"
            className="w-full bg-[#29a9eb] text-white py-3 px-6 rounded-lg flex items-center justify-center font-medium"
          >
            <Home size={20} className="mr-2" />
            Back to Home
          </Link>

          <button className="w-full border border-gray-300 text-gray-700 py-3 px-6 rounded-lg flex items-center justify-center font-medium">
            <Share2 size={20} className="mr-2" />
            Share Receipt
          </button>

            {transactionData.status !== "pending" && (
              <Link
                href="/recharge"
                className="w-full border border-[#29a9eb] text-[#29a9eb] py-3 px-6 rounded-lg flex items-center justify-center font-medium"
              >
                Recharge Again
              </Link>
            )}
        </div>
      </div>
    </div>
  )
}
