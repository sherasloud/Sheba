"use client"

import { useState, useEffect } from "react"
import { ArrowLeft, CheckCircle, AlertTriangle } from "lucide-react"
import { useRouter } from "next/navigation"

const billProviders: { [key: string]: any[] } = {}

export default function BillPage() {
  const router = useRouter()
  const [selectedCategory, setSelectedCategory] = useState("")
  const [selectedProvider, setSelectedProvider] = useState<any>(null)
  const [step, setStep] = useState(1)
  const [billDetails, setBillDetails] = useState({
    accountNumber: "",
    customerName: "",
    amount: "",
    dueDate: "",
    billMonth: "",
    providerNumber: "",
  })
  const [pin, setPin] = useState("")
  const [error, setError] = useState("")
  const [success, setSuccess] = useState(false)
  const [balance, setBalance] = useState(0)
  const [isLoading, setIsLoading] = useState(false)
  const [isBillIdFocused, setIsBillIdFocused] = useState(false)
  const [billInfo, setBillInfo] = useState<any>(null)
  const [providers, setProviders] = useState<{ [key: string]: any[] }>({})

  useEffect(() => {
    // Load current balance
    const storedBalance = localStorage.getItem("userBalance")
    if (storedBalance) {
      setBalance(Number(storedBalance))
    }
    
    // Load bill providers from database
    loadBillProviders()
  }, [])

  const loadBillProviders = async () => {
    try {
      const response = await fetch('/api/bill-providers')
      if (response.ok) {
        const data = await response.json()
        const grouped: { [key: string]: any[] } = {}
        data.providers?.forEach((p: any) => {
          const category = String(p.category).toLowerCase()
          if (!grouped[category]) grouped[category] = []
          grouped[category].push(p)
        })
        setProviders(grouped)
      }
    } catch (error) {
      console.error("[v0] Failed to load bill providers:", error)
    }
  }

  const handleCategorySelect = (category: string) => {
    setSelectedCategory(category)
    setStep(2)
    setError("")
  }

  const handleProviderSelect = (provider: any) => {
    setSelectedProvider(provider)
    setStep(3)
    setError("")
  }

  const handleBillInquiry = () => {
    if (!billDetails.accountNumber) {
      setError("অনুগ্রহ করে অ্যাকাউন্ট নম্বর লিখুন")
      return
    }

    if (billDetails.accountNumber.length < 5) {
      setError("অ্যাকাউন্ট নম্বর কমপক্ষে ৫ অক্ষর হতে হবে")
      return
    }
    
    if (!billDetails.providerNumber) {
      setError("অনুগ্রহ করে প্রদানকারীর নম্বর লিখুন")
      return
    }

    if (billDetails.accountNumber.length < 5) {
      setError("Please enter a valid account number")
      return
    }

    setIsLoading(true)
    setError("")

    setIsLoading(false)
    setError(`${selectedProvider.name} এর real-time bill inquiry এখনো connected নয়। Provider API enable হলে এখানে আসল bill amount, due date এবং customer তথ্য দেখাবে।`)
  }

  const handlePayBill = async () => {
    if (!pin || pin.length !== 6) {
      setError("অনুগ্রহ করে ৬ সংখ্যার পিন লিখুন")
      return
    }

    const correctPin = localStorage.getItem("userPIN") || "123456"
    if (pin !== correctPin) {
      setError("Incorrect PIN")
      return
    }

    const totalAmount = Number(billInfo.amount) + (billInfo?.lateFee || 0)

    if (totalAmount > balance) {
      setError("Insufficient balance!")
      return
    }

    setIsLoading(true)
    setError("")

    try {
      const response = await fetch("/api/sohojxpay/bills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountNumber: billDetails.accountNumber,
          providerCode: selectedProvider.number,
          category: selectedCategory,
          amount: totalAmount,
          contactNumber: billDetails.providerNumber,
        }),
      })
      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.error || "Payment was not accepted")
      }

      const newBalance = balance - totalAmount
      setBalance(newBalance)
      localStorage.setItem("userBalance", newBalance.toString())

      const transaction = {
        id: Date.now(),
        type: "বিল পরিশোধ",
        amount: -totalAmount,
        to: selectedProvider.name,
        date: new Date().toLocaleDateString(),
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        details: {
          category: selectedCategory,
          accountNumber: billDetails.accountNumber,
          billMonth: billDetails.billMonth,
          providerNumber: billDetails.providerNumber,
          providerTransactionId: result.transactionId,
        },
      }

      const transactions = JSON.parse(localStorage.getItem("transactions") || "[]")
      transactions.push(transaction)
      localStorage.setItem("transactions", JSON.stringify(transactions))
      setSuccess(true)
    } catch (paymentError) {
      setError(paymentError instanceof Error ? paymentError.message : "Payment failed")
    } finally {
      setIsLoading(false)
    }
  }

  const filteredProviders = selectedCategory && providers[selectedCategory] ? providers[selectedCategory] : []

  // Success screen
  if (success) {
    return (
      <div className="flex min-h-screen flex-col bg-white text-[#38aef2]">
        <div className="bg-[#29a9eb] text-white p-4 flex items-center">
          <button onClick={() => router.push("/")} className="mr-4">
            <ArrowLeft size={24} />
          </button>
          <div className="text-xl font-medium">বিল পরিশোধ</div>
        </div>

        <div className="flex flex-col items-center justify-center flex-1 p-6">
          <div className="w-20 h-20 bg-green-500 rounded-full flex items-center justify-center mb-6">
            <CheckCircle size={40} className="text-white" />
          </div>

          <h2 className="text-2xl font-bold mb-2">Payment Successful!</h2>
          <p className="text-gray-600 mb-4">Your bill has been paid successfully</p>

          <div className="bg-gray-100 w-full rounded-lg p-4 mb-6">
            <div className="flex justify-between mb-2">
              <span className="text-gray-600">বিল প্রদানকারী:</span>
              <span className="font-bold">{selectedProvider.name}</span>
            </div>
            <div className="flex justify-between mb-2">
              <span className="text-gray-600">অ্যাকাউন্ট নম্বর:</span>
              <span className="font-bold">{billDetails.accountNumber}</span>
            </div>
            <div className="flex justify-between mb-2">
              <span className="text-gray-600">বিলের পরিমাণ:</span>
              <span className="font-bold">Tk{billDetails.amount}</span>
            </div>
            {billInfo?.lateFee > 0 && (
              <div className="flex justify-between mb-2">
                <span className="text-gray-600">Late Fee:</span>
                <span className="font-bold text-red-600">Tk{billInfo.lateFee}</span>
              </div>
            )}
            <div className="flex justify-between mb-2 border-t pt-2">
              <span className="text-gray-600">Total Paid:</span>
              <span className="font-bold text-green-600">
                Tk{Number(billDetails.amount) + (billInfo?.lateFee || 0)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">New Balance:</span>
              <span className="font-bold">Tk{balance.toLocaleString()}</span>
            </div>
          </div>

          <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-6 w-full">
            <p className="text-green-800 text-sm text-center">
              <strong>Payment Reference:</strong> {Math.random().toString(36).substring(2, 10).toUpperCase()}
              <br />
              <strong>Transaction ID:</strong> {Math.random().toString(36).substring(2, 15).toUpperCase()}
            </p>
          </div>

          <button
            onClick={() => router.push("/")}
            className="w-full rounded-full bg-[#38aef2] px-6 py-3 text-center text-lg font-light text-white shadow-sm transition hover:bg-[#249fe4]"
          >
            Done
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#38aef2]">
      {step === 1 && (
        <div className="flex h-[100dvh] max-h-[100dvh] flex-1 flex-col overflow-hidden bg-white px-4 pt-4">
          <button onClick={() => router.push("/")} className="flex h-10 w-10 items-center justify-center self-start rounded-full text-[#38aef2] transition-colors hover:bg-[#eaf7fe] active:scale-95" aria-label="হোমে ফিরে যান">
            <ArrowLeft size={28} strokeWidth={1.8} />
          </button>
          <h1 className="mb-24 text-center text-[4rem] font-light tracking-tight text-[#38aef2]">বিল পে</h1>

          <div className="space-y-28">
            <button onClick={() => handleCategorySelect("electricity")} className="flex w-full flex-col items-center gap-5 border-0 bg-transparent text-center transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38aef2]">
              <div className="flex items-center justify-center text-6xl" aria-hidden="true">💡</div>
              <h3 className="text-4xl font-light text-[#142033]">বিদ্যুৎ বিল</h3>
            </button>
            <button onClick={() => handleCategorySelect("water")} className="flex w-full flex-col items-center gap-5 border-0 bg-transparent text-center transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38aef2]">
              <div className="flex items-center justify-center text-6xl" aria-hidden="true">💧</div>
              <h3 className="text-4xl font-light text-[#38aef2]">পানি বিল</h3>
            </button>
            <button onClick={() => handleCategorySelect("gas")} className="flex w-full flex-col items-center gap-5 border-0 bg-transparent text-center transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38aef2]">
              <div className="flex items-center justify-center text-6xl" aria-hidden="true">🔥</div>
              <h3 className="text-4xl font-light text-[#f47b20]">গ্যাস বিল</h3>
            </button>
          </div>
        </div>
      )}

  {step === 2 && (
  <div className="flex flex-1 flex-col bg-white px-6 pb-10 pt-2 sm:px-10">
  <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col">
  <button onClick={() => setStep(1)} className="mb-4 flex w-fit items-center gap-2 text-sm font-medium text-[#142033]" aria-label="Back to bill categories">
  <ArrowLeft size={22} strokeWidth={1.8} />
  Back
  </button>
  <div className="mb-3 text-center">
  <p className="mb-2 text-5xl font-normal tracking-tight text-[#36aaf0] sm:text-6xl">বিল পরিশোধ</p>
  <p className="mt-3 text-sm leading-6 text-slate-500">যে বিদ্যুৎ অ্যাকাউন্টের বিল পরিশোধ করতে চান, সেটি নির্বাচন করুন।</p>
  </div>
  <div className={`flex flex-col ${selectedCategory === "gas" ? "flex-1 justify-evenly" : ""}`}>
  {filteredProviders.map((provider, index) => (
  <button key={index} onClick={() => handleProviderSelect(provider)} className={`group flex items-center border-0 bg-white px-2 text-left transition hover:bg-[#f7fcff] ${selectedCategory === "gas" ? "gap-4 py-3" : "gap-3 py-2"}`}>
  <div className={`flex ${selectedCategory === "gas" ? "h-14 w-14" : "h-11 w-11"} shrink-0 items-center justify-center overflow-hidden bg-transparent ${provider.id === "sohoj-west-zone-postpaid" ? "rounded-full" : "rounded-none"}`}>
  {provider.isImage ? <img src={provider.icon || "/placeholder.svg"} alt={`${provider.name} logo`} className={`${selectedCategory === "gas" ? "h-14 w-14" : "h-11 w-11"} object-contain`} /> : <span className="text-xl text-white">{provider.icon}</span>}
  </div>
  <div className="min-w-0 flex-1">
  <div className="truncate text-base font-semibold text-[#142033]">{provider.name}</div>
  <div className="mt-0.5 truncate text-xs text-slate-500">{provider.fullName || "বিদ্যুৎ সেব�� প্রদানকারী"}</div>
  {provider.source && <div className="mt-2 text-[11px] font-medium text-[#36aaf0]">{provider.source} প্রদানকারী</div>}
  </div>
  </button>
  ))}
  </div>
    </div>
  </div>
  )}

      {step === 3 && (
  <div className="flex h-[100dvh] max-h-[100dvh] flex-1 flex-col overflow-hidden bg-white px-3 py-3 text-[#36aaf0] sm:px-10 sm:py-6">
  <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center text-center">
    <button onClick={() => setStep(2)} className="self-start flex h-10 w-10 items-center justify-center rounded-full text-[#36aaf0]" aria-label="পিছনে যান"><ArrowLeft size={24} strokeWidth={1.8} /></button>
    <p className="mt-10 text-[2.75rem] font-normal leading-none tracking-tight text-[#36aaf0] sm:mt-14 sm:text-7xl">{selectedProvider.name.replace(/ (POSTPAID|PREPAID|SMART PREPAID)$/i, "")}</p>
    <p className="mt-10 text-[1.55rem] font-light leading-none text-[#36aaf0] sm:mt-16 sm:text-5xl">বিভাগ : {selectedCategory === "electricity" ? "বিদ্যুৎ" : selectedCategory === "water" ? "পানি" : selectedCategory === "gas" ? "গ্যাস" : selectedCategory === "internet" ? "ইন্টারনেট" : "মোবাইল"}</p>
    <p className="mt-20 text-[2rem] font-light leading-none text-[#72c6f4] sm:mt-36 sm:text-6xl">বিল আইডি দিন</p>
    <label className="sr-only" htmlFor="bill-id">বিল আইডি</label>
    <input id="bill-id" type="text" inputMode="numeric" value={billDetails.accountNumber} onFocus={() => setIsBillIdFocused(true)} onBlur={() => setIsBillIdFocused(false)} onChange={(event) => setBillDetails({ ...billDetails, accountNumber: event.target.value })} placeholder={isBillIdFocused ? "বিল নম্বর লিখুন" : ""} className="mt-8 h-12 w-[82%] border-0 bg-transparent text-center text-[2rem] font-light text-[#72c6f4] outline-none placeholder:text-[#72c6f4] focus:ring-0 sm:text-6xl" maxLength={selectedCategory === "mobile" ? 11 : undefined} />
    {error && <p className="mt-2 text-sm text-red-500">{error}</p>}
    <button onClick={handleBillInquiry} disabled={isLoading} className="mt-20 mb-2 min-h-12 w-[68%] rounded-full bg-[#36aaf0] px-3 py-2 text-2xl font-light text-white disabled:bg-gray-400 sm:mt-32 sm:mb-16 sm:min-h-16 sm:w-[66%] sm:text-3xl">{isLoading ? "Checking Bill..." : "Check Bill"}</button>
  </div>
</div>
      )}

      {step === 4 && billInfo && (
        <div className="p-6 flex flex-col flex-1">
          <button onClick={() => setStep(3)} className="mb-4 flex h-10 w-10 items-center justify-center rounded-full text-[#36aaf0]" aria-label="পিছনে যান"><ArrowLeft size={24} strokeWidth={1.8} /></button>
<div className="mb-4 text-center text-5xl font-normal tracking-tight text-[#36aaf0]">বিল পরিশোধ</div>
  <div className="mb-2 text-center text-2xl font-medium text-[#142033]">বিলের বিস্তারিত</div>
  <div className="mb-6 text-center text-gray-600">আপনার বিলের তথ্য যাচাই কর��ন</div>

          <div className="bg-gray-100 rounded-lg p-4 mb-6">
            <div className="space-y-3">
              <div className="flex justify-between">
                <span className="text-gray-600">বিল প্রদানকারী:</span>
                <span className="font-bold">{selectedProvider.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">অ্যাকাউন্ট নম্বর:</span>
                <span className="font-bold">{billInfo.accountNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Customer Name:</span>
                <span className="font-bold">{billInfo.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Bill Month:</span>
                <span className="font-bold">{billInfo.billMonth}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Issue Date:</span>
                <span className="font-bold">{billInfo.issueDate}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Due Date:</span>
                <span className={`font-bold ${billInfo.status === "Overdue" ? "text-red-600" : "text-orange-600"}`}>
                  {billInfo.dueDate}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Status:</span>
                <span className={`font-bold ${billInfo.status === "Overdue" ? "text-red-600" : "text-orange-600"}`}>
                  {billInfo.status}
                </span>
              </div>
              <div className="border-t pt-3">
                <div className="flex justify-between">
                  <span className="text-gray-600">বিলের পরিমাণ:</span>
                  <span className="font-bold">Tk{billInfo.amount}</span>
                </div>
                {billInfo.lateFee > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">Late Fee:</span>
                    <span className="font-bold text-red-600">Tk{billInfo.lateFee}</span>
                  </div>
                )}
                <div className="flex justify-between text-lg border-t pt-2 mt-2">
                  <span className="font-bold">Total Amount:</span>
                  <span className="font-bold text-[#29a9eb]">Tk{billInfo.amount + billInfo.lateFee}</span>
                </div>
              </div>
            </div>
          </div>

          {billInfo.status === "Overdue" && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-4">
              <div className="flex items-start">
                <AlertTriangle size={20} className="text-red-600 mr-3 mt-0.5" />
                <div>
                  <p className="text-red-800 text-sm font-medium mb-1">Overdue Bill</p>
                  <p className="text-red-700 text-xs">
                    This bill is overdue. Late fee of Tk{billInfo.lateFee} has been added. Pay now to avoid service
                    disconnection.
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="mb-2 flex items-center">
            <div className="mr-2">🔒</div>
            <div>6-Digit PIN</div>
          </div>

          <input
            type="password"
            className="border rounded-md p-4 mb-2 text-center"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            maxLength={6}
            placeholder="••••••"
          />

          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 mb-4">
            <div className="text-sm text-blue-800">
              <div>Your Balance: Tk{balance.toLocaleString()}</div>
              <div>After Payment: Tk{(balance - (billInfo.amount + billInfo.lateFee)).toLocaleString()}</div>
            </div>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-4">
              <p className="text-red-800 text-sm">{error}</p>
            </div>
          )}

          <button
            onClick={handlePayBill}
            disabled={isLoading}
            className="mt-auto rounded-full bg-[#38aef2] p-4 text-xl font-light text-white shadow-sm transition hover:bg-[#249fe4] disabled:bg-gray-400"
          >
            {isLoading ? "Processing Payment..." : `Pay Tk${billInfo.amount + billInfo.lateFee}`}
          </button>
        </div>
      )}
    </div>
  )
}
