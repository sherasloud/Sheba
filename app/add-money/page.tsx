"use client"

import { useState, useEffect, useRef } from "react"
import { ArrowLeft, Copy, Check } from "lucide-react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import VerificationRequired from "@/components/verification-required"
import { cardProviders } from "@/lib/data/static-data"

import { bangladeshBanks } from "@/lib/bangladesh-banks"

export default function AddMoneyPage() {
  const router = useRouter()
  const [isVerified, setIsVerified] = useState(false)
  const [selectedMethod, setSelectedMethod] = useState("")
  const [selectedCardType, setSelectedCardType] = useState("") // New state for selected card type
  const [step, setStep] = useState(1)
  const [amount, setAmount] = useState("")
  const [pin, setPin] = useState("")
  const [error, setError] = useState("")
  const [success, setSuccess] = useState(false)
  const [pendingNotice, setPendingNotice] = useState("") // a paid or still-processing top-up
  const [balance, setBalance] = useState(0)
  const [cardBalance, setCardBalance] = useState(0)
  const [isLoading, setIsLoading] = useState(false)
  const [redirecting, setRedirecting] = useState(false)
  const [checkoutUrl, setCheckoutUrl] = useState("")
  const checkoutStartedRef = useRef(false)
  const [transactionIdCopied, setTransactionIdCopied] = useState(false)
  const [transactionId, setTransactionId] = useState("")

  // Bank details
  const [bankDetails, setBankDetails] = useState({
    bankName: "",
    accountNumber: "",
    routingNumber: "",
  })

  // Card details
  const [cardDetails, setCardDetails] = useState({
    cardNumber: "",
    expiryDate: "",
    cvv: "",
    cardholderName: "",
  })

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search)
    const paymentStatus = searchParams.get("payment")
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const showSuccess = (returnedAmount: string | null) => {
      setPendingNotice("")
      if (returnedAmount) setAmount(returnedAmount)
      setSuccess(true)
      const addedAmount = Number(returnedAmount || amount || 0).toLocaleString("en-US")
      const transactionEmail = localStorage.getItem("shebaTransactionEmail")
      if (transactionEmail) {
        void fetch("/api/notifications/transaction-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: transactionEmail, title: "Add Money successful", amount: `${addedAmount} ৳`, details: "Money was added to your Sheba wallet." }),
        })
      }
      if ("Notification" in window) {
        const showNotification = () => new Notification("Add Money successful", {
          body: `আপনার wallet-এ ${addedAmount} ৳ যোগ হয়েছে।`,
          icon: "/icon-192x192.png",
        })
        if (Notification.permission === "granted") showNotification()
        else if (Notification.permission === "default") Notification.requestPermission().then((permission) => {
          if (permission === "granted") showNotification()
        })
      }
      localStorage.removeItem("paystationAmount")
      localStorage.removeItem("paystationInvoice")
      window.history.replaceState({}, "", "/add-money")
    }

    // Ask the server about an unfinished top-up. It credits the wallet at most once, so repeating is safe.
    const recheck = async (invoice: string, visible: boolean, attempt = 1) => {
      let state = "unverified"
      let paidAmount: number | undefined
      let message = ""
      let providerStatus = ""
      try {
        const response = await fetch("/api/paystation/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ invoice }),
        })
        const result = await response.json()
        if (response.ok) {
          state = result.state
          paidAmount = result.amount
          providerStatus = result.providerStatus ?? ""
        } else if (response.status === 401) {
          message = result.message
        }
      } catch {
        // offline: keep the invoice and try again
      }
      if (stopped) return

      if (state === "success") {
        showSuccess(paidAmount === undefined ? null : String(paidAmount))
        return
      }
      // The server keeps checking this top-up for days, so the phone may forget it after a few tries.
      if (state === "failed" && (!visible || attempt >= 4)) {
        localStorage.removeItem("paystationInvoice")
        localStorage.removeItem("paystationAmount")
        setPendingNotice("")
        if (visible) {
          setPendingNotice(
            `পেমেন্ট সম্পন্ন হয়নি। কার্ড থেকে টাকা কাটলে আবার পেমেন্ট করবেন না, পরে এই পাতা খুলুন। পেমেন্ট নম্বর: ${invoice}`,
          )
        }
        return
      }
      if (!visible) return
      if (message) {
        setPendingNotice(message)
        return
      }
      if (attempt < 12 && state !== "review") {
        setPendingNotice("পেমেন্ট যাচাই হচ্ছে। একটু অপেক্ষা করুন, আবার পেমেন্ট করবেন না।")
        timer = setTimeout(() => void recheck(invoice, visible, attempt + 1), 10_000)
        return
      }
      setPendingNotice(
        `পেমেন্টটি এখনো যাচাই হয়নি। কার্ড থেকে টাকা কাটলে আবার পেমেন্ট করবেন না। পরে এই পাতা খুললে আবার যাচাই হবে। পেমেন্ট নম্বর: ${invoice}${providerStatus ? ` (${providerStatus})` : ""}`,
      )
    }

    const storedInvoice = localStorage.getItem("paystationInvoice")
    if (paymentStatus === "success") {
      showSuccess(searchParams.get("amount") || localStorage.getItem("paystationAmount"))
    } else if (paymentStatus === "failed") {
      localStorage.removeItem("paystationInvoice")
      setError("পেমেন্ট সম্পন্ন হয়নি। আবার চেষ্টা করুন।")
    } else if (paymentStatus === "pending") {
      const invoice = searchParams.get("invoice") || storedInvoice
      setPendingNotice("পেমেন্ট যাচাই হচ্ছে। একটু অপেক্ষা করুন, আবার পেমেন্ট করবেন না।")
      if (invoice) void recheck(invoice, true)
    } else if (storedInvoice) {
      void recheck(storedInvoice, false) // an earlier top-up that never finished on this phone
    }

    // Top-ups the server knows about that were paid but never credited.
    if (!paymentStatus) {
      fetch("/api/paystation/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
        .then((response) => (response.ok ? response.json() : null))
        .then((result) => {
          if (!stopped && result?.credited > 0) showSuccess(String(result.credited))
        })
        .catch(() => {})
    }

    // Check verification status
    const userData = localStorage.getItem("userData")
    const storedVerified = localStorage.getItem("isVerified")

    if (userData) {
      const user = JSON.parse(userData)
      setIsVerified(user.isVerified || false)
    } else if (storedVerified) {
      setIsVerified(storedVerified === "true")
    }

    const fetchBalance = async () => {
  const currentPhone = localStorage.getItem("phoneNumber")
  if (currentPhone) {
        try {
          const response = await fetch(`/api/balance?phone=${currentPhone}`)
          const data = await response.json()
          if (data.balance !== undefined) {
            setBalance(data.balance)
            localStorage.setItem("userBalance", data.balance.toString())
            localStorage.setItem(`userBalance_${currentPhone}`, data.balance.toString())
          }
        } catch (error) {
          console.error("[v0] Failed to fetch balance from API:", error)
          // Fallback to localStorage
          const storedBalance = localStorage.getItem("userBalance")
          if (storedBalance) {
            setBalance(Number(storedBalance))
          }
        }
      }
    }

    fetchBalance()

    const storedCardBalance = localStorage.getItem("cardBalance")
    if (storedCardBalance) {
      setCardBalance(Number(storedCardBalance))
    } else {
      const initialCardBalance = 85000 // Tk85,000 initial card balance
      setCardBalance(initialCardBalance)
      localStorage.setItem("cardBalance", initialCardBalance.toString())
    }

    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [])

  const handleMethodSelect = (method: string) => {
    setSelectedMethod(method)
    setError("")
  }

  const handleMethodNext = () => {
    if (!selectedMethod) {
      setError("Please select Card or Bank Account")
      return
    }

    setStep(2)
    setError("")
  }

  const handleBankSelect = (bankName: string) => {
    setBankDetails((current) => ({ ...current, bankName }))
    setError("")
    setStep(3)
  }

  const handleCardTypeSelect = (cardType: string) => {
    setSelectedCardType(cardType)
    localStorage.setItem("selectedCardType", cardType)
    setError("")
    setAmount("")
    setStep(3)
  }

  const handleAmountNext = () => {
    if (!amount || isNaN(Number(amount)) || Number(amount) <= 0) {
      setError("Please enter a valid amount")
      return
    }

    if (Number(amount) < 10) {
      setError("Minimum amount is Tk10")
      return
    }

if (Number(amount) > 9000000) {
  setError("Maximum amount is Tk90,00,000 per transaction")
      return
    }

    setError("")
    if (selectedMethod === "card" || selectedMethod === "bank") {
      void startPayStationCheckout()
      return
    }

    setStep(4) // Bank details step
  }

  const validateBankDetails = () => {
    if (!bankDetails.bankName) {
      setError("Please select a bank")
      return false
    }
    if (!bankDetails.accountNumber || bankDetails.accountNumber.length < 10) {
      setError("Please enter a valid account number (minimum 10 digits)")
      return false
    }
    if (!/^\d+$/.test(bankDetails.accountNumber)) {
      setError("Account number should contain only numbers")
      return false
    }
    return true
  }

  const validateCardNumberLuhn = (cardNumber: string) => {
    const digits = cardNumber.replace(/\s/g, "")
    if (!/^\d{16}$/.test(digits)) return false

    let sum = 0
    let isEven = false

    for (let i = digits.length - 1; i >= 0; i--) {
      let digit = Number.parseInt(digits[i])

      if (isEven) {
        digit *= 2
        if (digit > 9) digit -= 9
      }

      sum += digit
      isEven = !isEven
    }

    return sum % 10 === 0
  }

  const validateCardDetails = () => {
    const cleanCardNumber = cardDetails.cardNumber.replace(/\s/g, "")

    if (!cleanCardNumber || cleanCardNumber.length < 13 || cleanCardNumber.length > 19) {
      setError("Please enter a valid card number")
      return false
    }

    if (!cardDetails.expiryDate || !/^\d{2}\/\d{2}$/.test(cardDetails.expiryDate)) {
      setError("Please enter expiry date in MM/YY format")
      return false
    }

  const [month, year] = cardDetails.expiryDate.split("/")
  const monthNumber = Number.parseInt(month)
  if (monthNumber < 1 || monthNumber > 12) {
    setError("Please enter a valid expiry month")
    return false
  }
  const expiryDate = new Date(2000 + Number.parseInt(year), monthNumber, 0, 23, 59, 59, 999)

    const today = new Date()
    if (expiryDate < today) {
      setError("Card has expired")
      return false
    }

    if (!/^\d{3,4}$/.test(cardDetails.cvv)) {
      setError("Please enter a valid CVV")
      return false
    }
    if (!cardDetails.cardholderName || cardDetails.cardholderName.length < 2) {
      setError("Please enter cardholder name")
      return false
    }
    return true
  }

  const startPayStationCheckout = async () => {
    if (checkoutStartedRef.current || isLoading) return

    const storedUserData = JSON.parse(localStorage.getItem("userData") || "{}")
    const currentPhone = localStorage.getItem("phoneNumber") || storedUserData.phone || storedUserData.phoneNumber || ""
    if (!currentPhone) {
      setError("Phone number not found. Please log in again.")
      return
    }

    checkoutStartedRef.current = true
    setIsLoading(true)
    setRedirecting(true)
    setError("")

    try {
      const userData = storedUserData
      const response = await fetch("/api/paystation/initiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(25_000),
        body: JSON.stringify({
          phoneNumber: currentPhone,
          amount: Number(amount),
          userEmail: userData.email || localStorage.getItem("shebaTransactionEmail") || "customer@sheba.com",
          userName: userData.name || "Customer",
          cardType: selectedCardType,
          bankName: bankDetails.bankName,
        }),
      })
      const result = await response.json().catch(() => ({ success: false, message: "পেমেন্ট শুরু করা যাচ্ছে না। আবার চেষ্টা করুন।" }))
      if (!response.ok || !result.success || !result.redirectUrl) {
        setError(result.message || "পেমেন্ট শুরু করা যাচ্ছে না। আবার চেষ্টা করুন।")
        checkoutStartedRef.current = false
        setIsLoading(false)
        setRedirecting(false)
        return
      }

      localStorage.setItem("paystationInvoice", result.invoiceNumber)
      localStorage.setItem("paystationAmount", String(amount))
      // Full-page redirect to PayStation (no iframe).
      window.location.assign(result.redirectUrl)
    } catch {
      checkoutStartedRef.current = false
      setIsLoading(false)
      setRedirecting(false)
      setError("সংযোগ করা যাচ্ছে না। আবার চেষ্টা করুন।")
    }
  }

  const handlePayStationFrameLoad = (event: React.SyntheticEvent<HTMLIFrameElement>) => {
    try {
      const frameUrl = new URL(event.currentTarget.contentWindow?.location.href || "")
      if (frameUrl.origin !== window.location.origin) return

      const paymentStatus = frameUrl.searchParams.get("payment")
      if (["success", "failed", "pending"].includes(paymentStatus || "")) {
        window.location.assign(frameUrl.href)
      }
    } catch {
      // Cross-origin checkout pages cannot be inspected by the parent page.
    }
  }

  const handleDetailsNext = () => {
    if (selectedMethod === "bank" && validateBankDetails()) {
      // Bank details are collected first; all Add Money methods use PayStation.
      void startPayStationCheckout()
    }
  }

  const handleBackStep = () => {
    if (step === 5) {
      setStep(4) // From PIN to Details
    } else if (step === 4) {
      setStep(3) // From Details to Amount
    } else if (step === 3) {
      if (selectedMethod === "card") {
        setStep(2) // From Amount (Card) to Card Type Selection
      } else {
        setStep(1) // From Amount (Bank) to Method Selection
      }
    } else if (step === 2) {
      setStep(1) // From Card Type Selection to Method Selection
    } else if (step === 1) {
      router.push("/") // Go back to home if on first step
    }
    setError("") // Clear error on back navigation
  }

  const formatCardNumber = (value: string) => {
    const v = value.replace(/\s+/g, "").replace(/[^0-9]/gi, "")
    const matches = v.match(/\d{4,16}/g)
    const match = (matches && matches[0]) || ""
    const parts = []
    for (let i = 0, len = match.length; i < len; i += 4) {
      parts.push(match.substring(i, i + 4))
    }
    if (parts.length) {
      return parts.join(" ")
    } else {
      return v
    }
  }

  const formatExpiryDate = (value: string) => {
    const v = value.replace(/\s+/g, "").replace(/[^0-9]/gi, "")
    if (v.length >= 2) {
      return v.substring(0, 2) + "/" + v.substring(2, 4)
    }
    return v
  }

  const handleAddMoney = async () => {
    if (!pin || pin.length !== 6) {
      setError("Please enter your 6-digit PIN")
      return
    }

    const correctPin = localStorage.getItem("userPIN") || "123456"
    if (pin !== correctPin) {
      setError("Incorrect PIN")
      return
    }

    if (selectedMethod === "card") {
      // Check if card has sufficient balance
      if (Number(amount) > cardBalance) {
        setError(`Insufficient card balance. Available: Tk${cardBalance.toLocaleString()}`)
        return
      }

      // Validate all card details are properly filled
      if (!validateCardDetails()) {
        return
      }
    }

    if (selectedMethod === "bank") {
      if (!validateBankDetails()) {
        return
      }
    }

    setIsLoading(true)
    setError("")

    try {
      const currentPhone = localStorage.getItem("phoneNumber")
      if (!currentPhone) {
        setError("Phone number not found. Please log in again.")
        setIsLoading(false)
        return
      }

      const userData = JSON.parse(localStorage.getItem("userData") || "{}")

      // Card and bank additions use Sheba's internal add-money flow until
      // the PayStation white-label checkout is available.

      const response = await fetch("/api/add-money", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phoneNumber: currentPhone,
          amount: Number(amount),
          method: selectedMethod,
          cardType: selectedCardType,
          userEmail: userData.email,
          userName: userData.name || "Customer",
        }),
      })

      const result = await response.json()

      if (!result.success) {
        setError(result.message || "Transaction failed. Please try again.")
        setIsLoading(false)
        return
      }

      console.log("[v0] Add Money successful, new balance:", result.newBalance)

      if (selectedMethod === "card") {
        const newCardBalance = cardBalance - Number(amount)
        setCardBalance(newCardBalance)
        localStorage.setItem("cardBalance", newCardBalance.toString())
      }

      const newShebaBalance = result.newBalance
      setBalance(newShebaBalance)
      localStorage.setItem("userBalance", newShebaBalance.toString())
      localStorage.setItem(`userBalance_${currentPhone}`, newShebaBalance.toString())

      const newTransactionId = `SHB${Date.now()}${Math.random().toString(36).substring(2, 8).toUpperCase()}`
      setTransactionId(newTransactionId)

      const transaction = {
        id: Date.now(),
        transactionId: newTransactionId,
        type: selectedMethod === "card" ? "Card to Sheba" : "Bank to Sheba",
        amount: Number(amount),
        method: selectedMethod === "card" ? `${selectedCardType} Card` : bankDetails.bankName, // Use selected card type
        status: "Completed",
        date: new Date().toLocaleDateString(),
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        fee: 0,
      }

      const transactions = JSON.parse(localStorage.getItem("transactions") || "[]")
      transactions.push(transaction)
      localStorage.setItem("transactions", JSON.stringify(transactions))

      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "userBalance",
          newValue: newShebaBalance.toString(),
          oldValue: balance.toString(),
        }),
      )

      setIsLoading(false)
      setSuccess(true)
    } catch (error) {
      console.error("[v0] Add Money error:", error)
      setIsLoading(false)
      setError("Transaction failed. Please try again.")
    }
  }

  if (success) {
    return (
      <div className="flex min-h-[100dvh] flex-col bg-white text-[#38afe8]">
        <main className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
          <div className="mb-7 flex h-24 w-24 items-center justify-center rounded-full bg-[#e8f7fd]">
            <Check size={56} strokeWidth={2.5} className="text-[#38afe8]" aria-hidden="true" />
          </div>
          <p className="mb-3 text-2xl font-normal tracking-tight sm:text-4xl">Sheba</p>
          <h1 className="mb-3 text-4xl font-normal tracking-tight sm:text-6xl">Add Money</h1>
          <p className="mb-12 text-2xl font-normal sm:text-4xl">সফল হয়েছে!</p>

          <div className="mb-10 flex flex-col items-center gap-2">
            <span className="text-2xl font-normal sm:text-4xl">Amount</span>
            <span className="text-5xl font-normal tracking-tight sm:text-7xl">{Number(amount || 0).toLocaleString("en-US")} ৳</span>
          </div>

          <button onClick={() => router.push("/")} className="w-full max-w-sm rounded-lg bg-[#38afe8] px-6 py-3 font-medium text-white">
            Done
          </button>
        </main>
      </div>
    )
  }

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-white text-[#38afe8]">
      <div className="flex items-center bg-white px-5 py-5">
        <button onClick={() => router.push("/")} className="text-[#38afe8]" aria-label="Back">
          <ArrowLeft size={24} />
        </button>
        {step !== 3 && <div className="ml-auto mr-auto text-lg font-medium text-[#38afe8]">Add Money</div>}
        {step !== 3 && <div className="w-6" />}
      </div>

      {step === 1 && (
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto bg-white px-5 pb-8 pt-7">
          {pendingNotice && (
            <p role="status" className="break-words rounded-xl bg-[#eaf6fd] p-4 text-base leading-relaxed text-[#142033]">
              {pendingNotice}
            </p>
          )}
          <button
            type="button"
            onClick={() => {
              handleMethodSelect("card")
              setStep(2)
            }}
            className="flex w-full items-center gap-4 rounded-2xl border border-white bg-white p-3 text-left"
          >
            <span className="grid h-14 w-14 shrink-0 place-items-center">
              <Image src="/banks/card-to-sheba.png" alt="" width={48} height={48} className="h-12 w-12 object-contain" />
            </span>
            <b className="text-[18px] font-normal text-[#142033]">Card to Sheba</b>
          </button>
          <button
            type="button"
            onClick={() => {
              handleMethodSelect("bank")
              setStep(2)
            }}
            className="flex w-full items-center gap-4 rounded-2xl border border-white bg-white p-3 text-left"
          >
            <span className="grid h-14 w-14 shrink-0 place-items-center">
              <Image src="/banks/bank-to-sheba.png" alt="" width={48} height={48} className="h-12 w-12 object-contain" />
            </span>
            <b className="text-[18px] font-normal text-[#142033]">Bank to Sheba</b>
          </button>

          {error && <div className="mt-4 text-center text-red-500">{error}</div>}
        </div>
      )}

      {step === 2 && selectedMethod === "card" && (
        <div className="flex flex-1 flex-col items-center overflow-y-auto bg-white px-6 pb-8 pt-10">
          <h1 className="mb-12 text-center text-4xl font-normal text-[#38afe8]">কার্ড নির্বাচন করুন</h1>

          <div className="flex w-full max-w-xs flex-col items-center gap-10">
            {cardProviders.map((provider) => (
              <button
                type="button"
                key={provider.name}
                onClick={() => handleCardTypeSelect(provider.name)}
                className="flex w-full flex-col items-center p-2"
              >
                <div className="flex h-28 w-full items-center justify-center">
                  <Image
                    src={provider.logo || "/placeholder.svg"}
                    alt={provider.name}
                    width={190}
                    height={100}
                    className="max-h-24 w-auto object-contain"
                  />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 2 && selectedMethod === "bank" && (
        <div className="flex flex-1 flex-col overflow-y-auto bg-white px-5 pb-8 pt-8 text-[#142033]">
          <h1 className="mb-8 text-center text-[2.35rem] font-normal leading-tight text-[#38afe8]">ব্যাংক নির্বাচন করুন</h1>
          <section className="mx-auto flex w-full max-w-md flex-col gap-3" aria-label="বাংলাদেশের ব্যাংক">
            {bangladeshBanks.map((bank) => (
              <button
                key={bank.name}
                type="button"
                onClick={() => handleBankSelect(bank.name)}
                className="flex min-h-[100px] w-full items-center gap-6 px-2 text-left transition-transform active:scale-[0.98]"
              >
                {bank.logo ? (
                  <Image src={bank.logo} alt={`${bank.shortName} logo`} width={140} height={86} className="h-20 w-32 object-contain" />
                ) : (
                  <span aria-hidden="true" className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-sky-50 text-sm font-bold text-sky-700">
                    {bank.initials ?? bank.shortName.split(" ").map((word) => word[0]).join("").slice(0, 3)}
                  </span>
                )}
                <span className="text-lg font-medium text-[#182431]">{bank.shortName}</span>
              </button>
            ))}
          </section>
        </div>
      )}

      {step === 3 && (
        <div className="flex flex-1 flex-col overflow-y-auto bg-white px-8 pb-8 pt-16">
          {selectedMethod === "card" ? (
            <>
              <h1 className="mb-24 text-center text-[3.25rem] font-normal leading-tight text-[#38afe8]">এমাউন্ট লিখুন</h1>
              <div className="mb-16 flex min-h-24 w-full items-center justify-center gap-2 overflow-visible text-black">
                <input
                  type="text"
                  aria-label="Amount"
                  className="add-money-amount-input h-24 shrink-0 border-0 bg-transparent p-0 text-right font-normal leading-none text-black outline-none placeholder:text-black"
                  style={{ width: `${Math.max(amount.length, 1)}ch`, lineHeight: "1", fontWeight: 400 }}
                  value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="0"
                  inputMode="numeric"
                />
                <span className="add-money-amount-currency shrink-0 font-normal leading-none">৳</span>
              </div>
              {error && <div className="mb-4 text-center text-red-500">{error}</div>}
              <div className="flex justify-center"><button className={`mobile-button w-full max-w-sm rounded-full py-5 font-normal disabled:opacity-60 ${isLoading ? "text-2xl" : "text-5xl"}`} onClick={handleAmountNext} disabled={isLoading}>{isLoading ? "অপেক্ষা করুন..." : "Next"}</button></div>
            </>
          ) : (
            <>
              <h1 className="mb-24 text-center text-[3.25rem] font-normal leading-tight text-[#38afe8]">এমাউন্ট লিখুন</h1>
              <div className="mb-16 flex min-h-24 w-full items-center justify-center gap-2 overflow-visible text-black">
                <input
                  type="text"
                  aria-label="Amount"
                  inputMode="numeric"
                  className="add-money-amount-input h-24 shrink-0 border-0 bg-transparent p-0 text-right font-normal leading-none text-black outline-none placeholder:text-black"
                  style={{ width: `${Math.max(amount.length, 1)}ch`, lineHeight: "1", fontWeight: 400 }}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ""))}
                  placeholder="0"
                />
                <span className="add-money-amount-currency shrink-0 font-normal leading-none">৳</span>
              </div>
              {error && <div className="mb-4 text-center text-red-500">{error}</div>}
              <div className="flex justify-center"><button className={`mobile-button w-full max-w-sm rounded-full py-5 font-normal disabled:opacity-60 ${isLoading ? "text-2xl" : "text-5xl"}`} onClick={handleAmountNext} disabled={isLoading}>{isLoading ? "অপেক্ষা করুন..." : "Next"}</button></div>
            </>
          )}
        </div>
      )}

      {step === 4 && selectedMethod === "bank" && (
        <div className="flex flex-1 flex-col overflow-y-auto bg-white px-6 pb-8 pt-10 text-black">
          <h1 className="mb-4 text-center text-4xl font-normal text-[#38afe8]">ব্যাংক তথ্য</h1>
          <div className="mb-8 text-center text-[72px] font-normal leading-none text-[#38afe8]">৳{amount}</div>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-2">Select Bank</label>
              <select
                className="w-full border rounded-md p-3"
                value={bankDetails.bankName}
                onChange={(e) => setBankDetails({ ...bankDetails, bankName: e.target.value })}
              >
                <option value="">Choose your bank</option>
                {bangladeshBanks.map((bank) => (
                  <option key={bank.name} value={bank.name}>{bank.shortName}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">Account Number</label>
              <input
                type="text"
                className="w-full border rounded-md p-3"
                value={bankDetails.accountNumber}
                onChange={(e) => setBankDetails({ ...bankDetails, accountNumber: e.target.value.replace(/\D/g, "") })}
                placeholder="Enter your account number"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">Routing Number (Optional)</label>
              <input
                type="text"
                className="w-full border rounded-md p-3"
                value={bankDetails.routingNumber}
                onChange={(e) => setBankDetails({ ...bankDetails, routingNumber: e.target.value })}
                placeholder="Enter routing number if required"
              />
            </div>
          </div>

          {error && <div className="text-red-500 mb-4">{error}</div>}

          <div className="flex space-x-2 mt-auto">
            <button
              className="flex-1 border border-gray-300 p-4 rounded-md touch-manipulation"
              onClick={handleBackStep}
            >
              Back
            </button>
            <button className="flex-1 mobile-button" onClick={handleDetailsNext}>
              Next
            </button>
          </div>
        </div>
      )}

      {step === 5 && (
        <div className="flex flex-1 flex-col overflow-y-auto px-5 py-6">
          <div className="text-2xl font-bold mb-2">Enter PIN</div>
          <div className="text-[#38afe8] mb-1">Amount: Tk{amount}</div>
          <div className="text-[#38afe8] mb-8">
            {selectedMethod === "card" ? `From: ${selectedCardType} Card` : `From: ${bankDetails.bankName}`}
          </div>

          {selectedMethod === "card" && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 mb-4">
              <div className="text-sm text-[#38afe8]">
                <div>⚠️ Tk{amount} will be deducted from your card</div>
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

          {error && <div className="text-red-500 mb-4">{error}</div>}

          <div className="flex space-x-2 mt-auto">
            <button
              className="flex-1 border border-gray-300 p-4 rounded-md touch-manipulation"
              onClick={handleBackStep}
            >
              Back
            </button>
            <button className="mobile-button flex-1 rounded-full bg-[#38afe8] font-semibold shadow-[0_6px_16px_rgba(56,175,232,0.24)] hover:bg-[#249bd4]" onClick={handleAddMoney} disabled={isLoading}>
              {isLoading ? "Processing..." : "Add Money"}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
