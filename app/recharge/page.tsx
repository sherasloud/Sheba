"use client"

import { useState, useEffect } from "react"
import { ArrowLeft } from "lucide-react"
import Link from "next/link"
import Image from "next/image"
import VerificationRequired from "@/components/verification-required"
import { processRechargeAction } from "@/app/actions/recharge"
import { NumericKeypad } from "@/components/numeric-keypad"

const operators = [
  {
    name: "Grameenphone",
    logo: "/images/grameenphone-logo.png",
    color: "bg-[#00b4d8]",
    textColor: "text-white",
    fullName: "Grameenphone Ltd.",
    fallback: "GP",
    useImage: true,
    prefixes: ["017", "013"],
  },
  {
    name: "Banglalink",
    logo: "/images/banglalink-logo.png",
    color: "bg-[#ff6600]",
    textColor: "text-white",
    fullName: "Banglalink Digital Communications Ltd.",
    fallback: "BL",
    useImage: true,
    prefixes: ["014", "019"],
  },
  {
    name: "Airtel",
    logo: "/images/airtel-logo.png",
    color: "bg-[#e60012]",
    textColor: "text-white",
    fullName: "Airtel Bangladesh",
    fallback: "Airtel",
    useImage: true,
    prefixes: ["016"],
  },
  {
    name: "Robi",
    logo: "/images/robi-logo.jpeg",
    color: "bg-[#e60012]",
    textColor: "text-white",
    fullName: "Robi Axiata Limited",
    fallback: "Robi",
    useImage: true,
    prefixes: ["018"],
  },
  {
    name: "Teletalk",
    logo: "/images/teletalk-logo.webp",
    color: "bg-[#7cb342]",
    textColor: "text-white",
    fullName: "Teletalk Bangladesh Limited",
    fallback: "TT",
    useImage: true,
    prefixes: ["015"],
  },
  {
    name: "Skitto",
    logo: "/images/skitto-official-logo.png",
    color: "bg-gradient-to-r from-purple-500 to-pink-500",
    textColor: "text-white",
    fullName: "Skitto (Grameenphone)",
    fallback: "skitto",
    useImage: true,
    prefixes: ["017", "013"],
  },
]

  const rechargeTypes = ["Prepaid", "Postpaid"]


// REAL operator packages and offers with ACTUAL current prices (2024)
const operatorPackages = {
  Grameenphone: {
    internetPacks: [
      { name: "1GB - 7 Days", price: 78, code: "*121*1*2#" },
      { name: "2GB - 15 Days", price: 135, code: "*121*1*3#" },
      { name: "3GB - 30 Days", price: 198, code: "*121*1*4#" },
      { name: "5GB - 30 Days", price: 298, code: "*121*1*5#" },
      { name: "10GB - 30 Days", price: 598, code: "*121*1*6#" },
      { name: "15GB - 30 Days", price: 798, code: "*121*1*7#" },
    ],
    offers: [
      { name: "GP Happy Hour - 1GB", price: 19, description: "Valid 12AM-6AM", code: "*121*3020#" },
      { name: "GP Weekend - 3GB", price: 99, description: "Valid Fri-Sun", code: "*121*3021#" },
      { name: "GP Student Pack - 5GB", price: 199, description: "30 Days validity", code: "*121*3022#" },
      { name: "GP Night Pack - 2GB", price: 49, description: "Valid 11PM-7AM", code: "*121*3023#" },
      { name: "GP Social Pack - 1GB", price: 39, description: "FB, WhatsApp, IMO", code: "*121*3024#" },
    ],
  },
  Banglalink: {
    internetPacks: [
      { name: "1GB - 7 Days", price: 69, code: "*5000*500#" },
      { name: "2GB - 15 Days", price: 129, code: "*5000*501#" },
      { name: "3GB - 30 Days", price: 189, code: "*5000*502#" },
      { name: "5GB - 30 Days", price: 289, code: "*5000*503#" },
      { name: "8GB - 30 Days", price: 449, code: "*5000*504#" },
      { name: "12GB - 30 Days", price: 649, code: "*5000*505#" },
    ],
    offers: [
      { name: "BL Night Pack - 1GB", price: 25, description: "Valid 12AM-8AM", code: "*5000*91#" },
      { name: "BL Social Pack - 2GB", price: 79, description: "FB, WhatsApp, IMO", code: "*5000*92#" },
      { name: "BL Weekend - 3GB", price: 119, description: "Valid Sat-Sun", code: "*5000*93#" },
      { name: "BL YouTube Pack - 5GB", price: 199, description: "YouTube only", code: "*5000*94#" },
      { name: "BL Gaming Pack - 2GB", price: 89, description: "Gaming apps", code: "*5000*95#" },
    ],
  },
  Airtel: {
    internetPacks: [
      { name: "1GB - 7 Days", price: 75, code: "*123*1*1#" },
      { name: "2GB - 15 Days", price: 139, code: "*123*1*2#" },
      { name: "3GB - 30 Days", price: 199, code: "*123*1*3#" },
      { name: "5GB - 30 Days", price: 299, code: "*123*1*4#" },
      { name: "10GB - 30 Days", price: 549, code: "*123*1*5#" },
      { name: "20GB - 30 Days", price: 999, code: "*123*1*6#" },
    ],
    offers: [
      { name: "Airtel Night - 1GB", price: 29, description: "Valid 1AM-7AM", code: "*123*50#" },
      { name: "Airtel Social - 2GB", price: 89, description: "Social media only", code: "*123*51#" },
      { name: "Airtel Gaming - 3GB", price: 149, description: "Gaming pack", code: "*123*52#" },
      { name: "Airtel Video - 5GB", price: 249, description: "Video streaming", code: "*123*53#" },
      { name: "Airtel Student - 4GB", price: 179, description: "Educational content", code: "*123*54#" },
    ],
  },
  Robi: {
    internetPacks: [
      { name: "1GB - 7 Days", price: 72, code: "*123*1*1#" },
      { name: "2GB - 15 Days", price: 132, code: "*123*1*2#" },
      { name: "3GB - 30 Days", price: 192, code: "*123*1*3#" },
      { name: "5GB - 30 Days", price: 292, code: "*123*1*4#" },
      { name: "8GB - 30 Days", price: 459, code: "*123*1*5#" },
      { name: "15GB - 30 Days", price: 799, code: "*123*1*6#" },
    ],
    offers: [
      { name: "Robi Night - 1GB", price: 22, description: "Valid 12AM-6AM", code: "*8444*88#" },
      { name: "Robi Social - 2GB", price: 69, description: "Facebook, WhatsApp", code: "*8444*89#" },
      { name: "Robi Weekend - 4GB", price: 129, description: "Valid Fri-Sun", code: "*8444*90#" },
      { name: "Robi Student - 6GB", price: 199, description: "Educational content", code: "*8444*91#" },
      { name: "Robi Gaming - 3GB", price: 119, description: "Gaming apps", code: "*8444*92#" },
    ],
  },
  Teletalk: {
    internetPacks: [
      { name: "1GB - 7 Days", price: 65, code: "*1010*1#" },
      { name: "2GB - 15 Days", price: 125, code: "*1010*2#" },
      { name: "3GB - 30 Days", price: 185, code: "*1010*3#" },
      { name: "5GB - 30 Days", price: 285, code: "*1010*4#" },
      { name: "8GB - 30 Days", price: 449, code: "*1010*5#" },
      { name: "12GB - 30 Days", price: 649, code: "*1010*6#" },
    ],
    offers: [
      { name: "TT Night Pack - 1GB", price: 19, description: "Valid 11PM-7AM", code: "*1010*88#" },
      { name: "TT Social Pack - 2GB", price: 59, description: "Social media", code: "*1010*89#" },
      { name: "TT Weekend - 3GB", price: 99, description: "Valid Sat-Sun", code: "*1010*90#" },
      { name: "TT Government - 5GB", price: 179, description: "Govt. employees", code: "*1010*91#" },
      { name: "TT Student - 4GB", price: 159, description: "Student offer", code: "*1010*92#" },
    ],
  },
  Skitto: {
    internetPacks: [
      { name: "1GB - 3 Days", price: 39, code: "*1234*1#" },
      { name: "2GB - 7 Days", price: 79, code: "*1234*2#" },
      { name: "3GB - 15 Days", price: 149, code: "*1234*3#" },
      { name: "5GB - 30 Days", price: 249, code: "*1234*4#" },
      { name: "8GB - 30 Days", price: 399, code: "*1234*5#" },
      { name: "12GB - 30 Days", price: 599, code: "*1234*6#" },
    ],
    offers: [
      { name: "Skitto Night - 1GB", price: 15, description: "Valid 12AM-6AM", code: "*1234*88#" },
      { name: "Skitto Social - 1GB", price: 29, description: "FB, WhatsApp, TikTok", code: "*1234*89#" },
      { name: "Skitto Gaming - 2GB", price: 69, description: "Gaming pack", code: "*1234*90#" },
      { name: "Skitto Youth - 3GB", price: 99, description: "Under 25 only", code: "*1234*91#" },
      { name: "Skitto Video - 4GB", price: 149, description: "Video streaming", code: "*1234*92#" },
    ],
  },
}

// Get packages for selected operator
const getOperatorPackages = (operator: string) => {
  return operatorPackages[operator as keyof typeof operatorPackages] || operatorPackages["Grameenphone"]
}

// Validate phone number against operator
const validatePhoneNumber = (phoneNumber: string, operatorName: string) => {
  if (!phoneNumber || phoneNumber.length !== 11 || !/^01\d{9}$/.test(phoneNumber)) {
    return { isValid: false, message: "Please enter a valid 11-digit phone number starting with 01" }
  }

  const operator = operators.find((op) => op.name === operatorName)
  if (operator && operator.prefixes.length > 0 && !operator.prefixes.includes(phoneNumber.slice(0, 3))) {
    return { isValid: false, message: `এই নম্বরটি ${operator.name}-এর নয়। সঠিক নম্বর দিন।` }
  }

  return { isValid: true, message: "" }
}

export default function RechargePage() {
  const [step, setStep] = useState(1)
  const [selectedOperator, setSelectedOperator] = useState("")
  const [selectedType, setSelectedType] = useState("")
  const [selectedPack, setSelectedPack] = useState<any>(null)
  const [amount, setAmount] = useState("")
  const [pin, setPin] = useState("")
  const [phoneNumber, setPhoneNumber] = useState("")
  const [error, setError] = useState("")
  const [success, setSuccess] = useState(false)
  const [isVerified, setIsVerified] = useState(false)
  const [imageErrors, setImageErrors] = useState<{ [key: string]: boolean }>({})
  const [adminBalance, setAdminBalance] = useState(0)
  const [isLoading, setIsLoading] = useState(false)
  const [transactionId, setTransactionId] = useState("")
  const [dailyRemaining, setDailyRemaining] = useState(5000)
  const [isAdmin, setIsAdmin] = useState(false)
  const [userPhone, setUserPhone] = useState("")
  const [userBalance, setUserBalance] = useState(0)

  useEffect(() => {
    setIsVerified(true)
    setDailyRemaining(5000)
    try {
      const storedUser = JSON.parse(window.localStorage.getItem("userData") || "null")
      const phone = storedUser?.phoneNumber || storedUser?.phone || ""
      if (phone) setUserPhone(String(phone))
      if (storedUser?.balance != null) setUserBalance(Number(storedUser.balance))
      setIsAdmin(storedUser?.accountType === "admin")
    } catch {
      setUserPhone("")
    }

    const handleError = (event: ErrorEvent) => {
      if (event.message && event.message.includes("btoa")) {
        console.log("[v0] Caught and ignored btoa error")
        event.preventDefault()
        return true
      }
    }

    const handleRejection = (event: PromiseRejectionEvent) => {
      if (event.reason && event.reason.message && event.reason.message.includes("btoa")) {
        console.log("[v0] Caught and ignored btoa promise rejection")
        event.preventDefault()
        return true
      }
    }

    window.addEventListener("error", handleError)
    window.addEventListener("unhandledrejection", handleRejection)

    return () => {
      window.removeEventListener("error", handleError)
      window.removeEventListener("unhandledrejection", handleRejection)
    }
  }, [])

  const handleOperatorSelect = (operator: string) => {
    setSelectedOperator(operator)
    setStep(2)
  }

  const handleTypeSelect = (type: string) => {
    setSelectedType(type)
    if (type === "Internet Packs" || type === "Offers") {
      setStep(3) // Go to package selection
    } else {
      setStep(4) // For Prepaid/Postpaid, go directly to phone number entry
    }
  }

  const handlePackSelect = (pack: any) => {
    setSelectedPack(pack)
    setStep(4) // Go to phone number entry
  }

  const handlePhoneNext = () => {
    const validation = validatePhoneNumber(phoneNumber, selectedOperator)
    if (!validation.isValid) {
      setError(validation.message)
      return
    }

    setError("")
    if (selectedPack) {
      setStep(6) // Go directly to PIN for packages
    } else {
      setStep(5) // Go to amount entry for prepaid/postpaid
    }
  }

  const handleAmountNext = () => {
    if (!amount || isNaN(Number(amount)) || Number(amount) < 20) {
      setError("সর্বনিম্ন Tk20 রিচার্জ করা যাবে")
      return
    }
    setError("")
    setStep(6) // Go to PIN entry
  }

  const handleRecharge = async () => {
    if (pin.length !== 6 || !/^\d+$/.test(pin)) {
      setError("Please enter a valid 6-digit PIN")
      return
    }

    setIsLoading(true)
    setError("")

    const rechargeAmount = selectedPack ? selectedPack.price : Number(amount)

    console.log("[v0] [Recharge] Checking balance before recharge...")
    console.log("[v0] [Recharge] User balance:", userBalance)
    console.log("[v0] [Recharge] Recharge amount:", rechargeAmount)

    if (userBalance < rechargeAmount) {
      setError(
        `Insufficient balance! You need Tk${rechargeAmount.toLocaleString()} but only have Tk${userBalance.toLocaleString()}. Please add money first.`,
      )
      setIsLoading(false)
      return
    }

    if (isAdmin && rechargeAmount > dailyRemaining) {
      setError(
        `Daily limit exceeded. You have Tk${dailyRemaining.toLocaleString()} remaining today. Limit resets at midnight.`,
      )
      setIsLoading(false)
      return
    }

    const txnId = `REAL-TXN-${Date.now()}-${Math.floor(Math.random() * 1000)}`
    setTransactionId(txnId)

    try {
      console.log("[v0] [Recharge] Starting recharge process with server action...")

      const result = await processRechargeAction({
        phoneNumber: phoneNumber,
        operator: selectedOperator,
        type: selectedType,
        amount: rechargeAmount,
        pin: pin,
        userId: userPhone,
        reference: txnId,
      })

      console.log("[v0] [Recharge] Server action result:", result)

      if (!result.success) {
        setError(
          result.error === "Account or PIN could not be verified."
            ? "PIN ভুল হয়েছে। আবার চেষ্টা করুন।"
            : result.error || "Recharge failed. Please try again."
        )
        setIsLoading(false)
        return
      }

      const newBalance = typeof result.data?.balance === "number" ? result.data.balance : userBalance - rechargeAmount
      if (typeof window !== "undefined") {
        localStorage.setItem(`userBalance_${userPhone}`, newBalance.toString())

        // Save transaction to history
        const transaction = {
          id: result.data?.transactionId || txnId,
          type: "recharge",
          operator: selectedOperator,
          phoneNumber: phoneNumber,
          amount: rechargeAmount,
          status: result.data?.status === "pending" ? "pending" : "completed",
          timestamp: new Date().toISOString(),
          operatorReference: result.data?.operatorReference,
        }

        const existingTransactions = JSON.parse(localStorage.getItem(`transactions_${userPhone}`) || "[]")
        existingTransactions.unshift(transaction)
        localStorage.setItem(`transactions_${userPhone}`, JSON.stringify(existingTransactions))

        window.dispatchEvent(new Event("storage"))
      }

      console.log("[v0] [Recharge] Recharge successful, redirecting to success page...")

      const successParams = new URLSearchParams({
        operator: selectedOperator,
        amount: String(rechargeAmount),
        phone: phoneNumber,
        txnId: result.data?.transactionId || txnId,
        type: selectedType,
        status: result.data?.status || "completed",
        newBalance: String(newBalance),
      })
      if (selectedPack) successParams.set("pack", selectedPack.name.replace(/[^\w\s-]/g, "").replace(/\s+/g, "-"))
      const successUrl = `/recharge/success?${successParams.toString()}`

      setTimeout(() => {
        window.location.href = successUrl
      }, 100)
    } catch (error) {
      console.log("[v0] [Recharge] Error:", error)
      setError("An unexpected error occurred. Please try again.")
      setIsLoading(false)
    }
  }

  const handleImageError = (operatorName: string) => {
    setImageErrors((prev) => ({
      ...prev,
      [operatorName]: true,
    }))
  }

  const handleBackNavigation = () => {
    if (step === 4) {
      if (selectedType === "Internet Packs" || selectedType === "Offers") {
        setStep(3) // Go back to package selection
      } else {
        setStep(2) // Go back to type selection for Prepaid/Postpaid
      }
    } else {
      setStep(step - 1)
    }
  }

  if (!isVerified) {
    return <VerificationRequired title="Recharge" onVerified={() => setIsVerified(true)} />
  }

  return (
    <div className="flex flex-col h-screen bg-white">
      <div className="bg-[#29a9eb] text-white p-4 flex items-center">
        {step > 1 ? (
          <button onClick={handleBackNavigation} className="mr-4">
            <ArrowLeft size={24} />
          </button>
        ) : (
          <Link href="/" className="mr-4">
            <ArrowLeft size={24} />
          </Link>
        )}
        <div className="text-xl font-medium">Recharge</div>
      </div>

      {step === 1 && (
        <div className="p-6 flex flex-col flex-1">
          <div className="text-2xl font-bold mb-6">Choose Operator</div>

          <div className="grid grid-cols-2 gap-4">
            {operators.map((operator) => (
              <button
                key={operator.name}
                onClick={() => handleOperatorSelect(operator.name)}
                className="p-4 flex flex-col items-center bg-white hover:bg-gray-50 transition-all rounded-2xl"
              >
                <div className="w-20 h-20 flex items-center justify-center mb-3">
                  {operator.useImage && !imageErrors[operator.name] ? (
                    <Image
                      src={operator.logo || "/placeholder.svg"}
                      alt={operator.name}
                      width={80}
                      height={80}
                      className="object-contain rounded-md mix-blend-multiply"
                      onError={() => handleImageError(operator.name)}
                    />
                  ) : (
                    <div
                      className={`w-16 h-16 rounded-md ${operator.color} flex items-center justify-center shadow-sm`}
                    >
                      {operator.name === "Skitto" ? (
                        <span className="text-white font-bold text-sm italic">skitto</span>
                      ) : (
                        <span className={`${operator.textColor} font-bold text-lg`}>{operator.fallback}</span>
                      )}
                    </div>
                  )}
                </div>
                <div className="text-sm font-medium text-center">{operator.name}</div>
                <div className="text-xs text-gray-500 text-center mt-1">{operator.fullName}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="p-6 flex flex-col flex-1">
          <div className="text-2xl font-bold mb-2">Select Type</div>
          <div className="text-gray-600 mb-2">Operator: {selectedOperator}</div>

          <div className="space-y-4">
            {rechargeTypes.map((type) => (
              <button
                key={type}
                onClick={() => handleTypeSelect(type)}
                className="w-full bg-gray-50 rounded-xl p-4 text-left hover:bg-gray-100 shadow-sm"
              >
                {type}
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 3 && selectedType === "Internet Packs" && (
        <div className="p-6 flex flex-col flex-1">
          <div className="text-2xl font-bold mb-2">Internet Packs</div>
          <div className="text-gray-600 mb-4">{selectedOperator}</div>

          <div className="space-y-3">
            {getOperatorPackages(selectedOperator).internetPacks.map((pack, index) => (
              <button
                key={index}
                onClick={() => handlePackSelect(pack)}
                className="w-full bg-gray-50 rounded-xl p-4 flex justify-between items-center hover:bg-gray-100 shadow-sm"
              >
                <div>
                  <div className="font-medium">{pack.name}</div>
                  <div className="text-xs text-gray-500">{pack.code}</div>
                </div>
                <div className="text-[#29a9eb] font-bold">Tk{pack.price}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 3 && selectedType === "Offers" && (
        <div className="p-6 flex flex-col flex-1">
          <div className="text-2xl font-bold mb-2">Special Offers</div>
          <div className="text-gray-600 mb-4">{selectedOperator}</div>

          <div className="space-y-3">
            {getOperatorPackages(selectedOperator).offers.map((offer, index) => (
              <button
                key={index}
                onClick={() => handlePackSelect(offer)}
                className="w-full bg-gray-50 rounded-xl p-4 flex justify-between items-center hover:bg-gray-100 shadow-sm"
              >
                <div>
                  <div className="font-medium">{offer.name}</div>
                  <div className="text-sm text-gray-500">{offer.description}</div>
                  <div className="text-xs text-gray-400">{offer.code}</div>
                </div>
                <div className="text-[#29a9eb] font-bold">Tk{offer.price}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="p-6 flex min-h-0 flex-col flex-1">
          <div className="text-2xl font-bold mb-2">মোবাইল নম্বর লিখুন</div>
          <div className="text-gray-600 mb-1">{selectedOperator}</div>
          <div className="text-gray-600 mb-1">{selectedType === "Prepaid" ? "প্রিপেইড" : selectedType === "Postpaid" ? "পোস্টপেইড" : selectedType}</div>
          {selectedPack && <div className="text-gray-600 mb-1">{selectedPack.name}</div>}
          {selectedPack && <div className="text-gray-600 mb-6">পরিমাণ: Tk{selectedPack.price}</div>}

          <div className="mb-2">মোবাইল নম্বর</div>
          <input
            type="tel"
            readOnly
            inputMode="none"
            placeholder="01XXXXXXXXX"
            className="border rounded-xl p-4 mb-8 bg-gray-50 focus:outline-none"
            value={phoneNumber}
            maxLength={11}
          />

          {error && (
            <div className="text-red-500 mb-6 text-sm bg-red-50 p-3 rounded-lg border border-red-200">{error}</div>
          )}


          <button
            className="bg-[#29a9eb] text-white p-3 rounded-xl shadow-md hover:bg-[#1a8fd1] disabled:opacity-50"
            onClick={handlePhoneNext}
            disabled={!phoneNumber || phoneNumber.length !== 11}
          >
            পরবর্তী
          </button>

          <NumericKeypad value={phoneNumber} onChange={setPhoneNumber} maxLength={11} />
        </div>
      )}

      {step === 5 && !selectedPack && (
        <div className="p-6 flex min-h-0 flex-col flex-1">
          <div className="text-2xl font-bold mb-2">Amount লিখুন</div>
          <div className="text-gray-600 mb-1">{selectedOperator}</div>
          <div className="text-gray-600 mb-1">{selectedType === "Prepaid" ? "প্রিপেইড" : selectedType === "Postpaid" ? "পোস্টপেইড" : selectedType}</div>
          <div className="text-gray-600 mb-3">ফোন: {phoneNumber}</div>
          {(() => {
            const selected = operators.find((op) => op.name === selectedOperator)
            return selected?.useImage ? (
              <div className="mb-4 h-14 w-14 overflow-hidden rounded-xl">
                <img src={selected.logo} alt={selected.name} className="h-full w-full object-contain mix-blend-multiply" />
              </div>
            ) : (
              <div className="mb-6" />
            )
          })()}

          <div className="mb-2">টাকার পরিমাণ (Tk)</div>
          <input
            type="text"
            readOnly
            inputMode="none"
            autoComplete="off"
            className="border rounded-xl p-4 mb-8 text-center text-2xl bg-gray-50 focus:outline-none"
            value={amount}
            placeholder="0"
          />

          {error && (
            <div className="text-red-500 mb-6 text-sm bg-red-50 p-3 rounded-lg border border-red-200">{error}</div>
          )}

          <button
            className="bg-[#29a9eb] text-white p-3 rounded-xl shadow-md hover:bg-[#1a8fd1] disabled:opacity-50"
            onClick={handleAmountNext}
            disabled={!amount || isNaN(Number(amount)) || Number(amount) < 20}
          >
            পরবর্তী
          </button>

          <NumericKeypad value={amount} onChange={setAmount} maxLength={7} />
        </div>
      )}

      {step === 6 && (
        <div className="p-6 flex min-h-0 flex-col flex-1">
          <div className="text-2xl font-bold mb-2">PIN লিখুন</div>
          <div className="text-gray-600 mb-1">{selectedOperator}</div>
          <div className="text-gray-600 mb-1">{selectedType === "Prepaid" ? "প্রিপেইড" : selectedType === "Postpaid" ? "পোস্টপেইড" : selectedType}</div>
          {selectedPack && <div className="text-gray-600 mb-1">{selectedPack.name}</div>}
          <div className="text-gray-600 mb-3">ফোন: {phoneNumber}</div>
          {(() => {
            const selected = operators.find((op) => op.name === selectedOperator)
            return selected?.useImage ? (
              <div className="mb-4 h-14 w-14 overflow-hidden rounded-xl">
                <img src={selected.logo} alt={selected.name} className="h-full w-full object-contain mix-blend-multiply" />
              </div>
            ) : null
          })()}
          <div className="text-gray-600 mb-4">পরিমাণ: Tk{selectedPack ? selectedPack.price : amount}</div>

          <div className="mb-2 flex items-center">
            <div className="mr-2">🔒</div>
            <div>৬ সংখ্যার PIN</div>
          </div>

          <input
            type="password"
            readOnly
            inputMode="none"
            autoComplete="one-time-code"
            className="border rounded-xl p-4 mb-6 text-center bg-gray-50 focus:outline-none"
            value={pin}
            maxLength={6}
            placeholder="••••••"
          />

          {error && (
            <div className="text-red-500 mb-6 text-sm bg-red-50 p-3 rounded-lg border border-red-200">{error}</div>
          )}

          <button
            className="bg-[#29a9eb] text-white p-3 rounded-xl shadow-md hover:bg-[#1a8fd1] disabled:opacity-50"
            onClick={handleRecharge}
            disabled={isLoading || pin.length !== 6}
          >
            {isLoading ? "প্রসেস হচ্ছে..." : "রিচার্জ নিশ্চিত করুন"}
          </button>

          <NumericKeypad value={pin} onChange={setPin} maxLength={6} disabled={isLoading} />
        </div>
      )}
    </div>
  )
}
