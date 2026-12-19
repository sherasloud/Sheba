"use client"

import { useState, useEffect, useRef } from "react"
import { ArrowLeft, Copy, Check } from "lucide-react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import VerificationRequired from "@/components/verification-required"
import { cardProviders } from "@/lib/data/static-data"

const bangladeshBanks: Array<{ name: string; shortName: string; logo?: string; initials?: string }> = [
  { name: "Dhaka Bank PLC", shortName: "Dhaka Bank", logo: "/banks/dhaka-bank.jpeg" },
  { name: "Bank Asia PLC", shortName: "Bank Asia", logo: "/banks/bank-asia.jpeg" },
  { name: "Pubali Bank PLC", shortName: "Pubali Bank", logo: "/banks/pubali-bank.jpeg" },
  { name: "Islami Bank Bangladesh PLC", shortName: "Islami Bank", logo: "/banks/islami-bank.jpeg" },
  { name: "City Bank PLC", shortName: "City Bank", logo: "/banks/city-bank.jpeg" },
  { name: "United Commercial Bank PLC", shortName: "United Commercial Bank", logo: "/banks/ucb-bank.jpeg" },
  { name: "AB Bank PLC", shortName: "AB Bank", logo: "/banks/ab-bank.jpeg" },
  { name: "Premier Bank PLC", shortName: "Premier Bank", logo: "/banks/premier-bank.jpeg" },
  { name: "Mutual Trust Bank PLC", shortName: "Mutual Trust Bank", logo: "/banks/mutual-trust-bank.jpeg" },
  { name: "Prime Bank PLC", shortName: "Prime Bank", logo: "/banks/prime-bank.jpeg" },
  { name: "Woori Bank Bangladesh Limited", shortName: "Woori Bank", logo: "/banks/woori-bank.jpeg" },
  { name: "Midland Bank PLC", shortName: "Midland Bank", logo: "/banks/midland-bank.jpeg" },
  { name: "ONE Bank PLC", shortName: "ONE Bank", logo: "/banks/one-bank.jpeg" },
  { name: "Community Bank Bangladesh PLC", shortName: "Community Bank", logo: "/banks/community-bank.jpeg" },
  { name: "Bangladesh Development Bank PLC", shortName: "Bangladesh Development Bank", logo: "/banks/bdbl-bank.jpeg" },
  { name: "Dutch-Bangla Bank PLC", shortName: "Dutch-Bangla Bank", logo: "/banks/dutch-bangla-bank.jpeg" },
  { name: "Al-Arafah Islami Bank PLC", shortName: "Al-Arafah Islami Bank", logo: "/banks/al-arafah-bank.jpeg" },
  { name: "Uttara Bank PLC", shortName: "Uttara Bank", logo: "/banks/uttara-bank.png" },
  { name: "Bangladesh Krishi Bank", shortName: "Krishi Bank", logo: "/banks/krishi-bank.png" },
  { name: "Mercantile Bank Limited", shortName: "Mercantile Bank", logo: "/banks/mercantile-bank.webp" },
  { name: "Social Islami Bank PLC", shortName: "Social Islami Bank", logo: "/banks/sibl-bank.jpeg" },
  { name: "NCC Bank PLC", shortName: "NCC Bank", logo: "/banks/ncc-bank.jpeg" },
  { name: "Modhumoti Bank PLC", shortName: "Modhumoti Bank", logo: "/banks/modhumoti-bank.png" },
  { name: "Rajshahi Krishi Unnayan Bank", shortName: "Rajshahi Krishi Bank", logo: "/banks/rajshahi-krishi-bank.jpeg" },
  { name: "Jamuna Bank PLC", shortName: "Jamuna Bank", logo: "/banks/jamuna-bank.png" },
  { name: "Standard Chartered Bank", shortName: "Standard Chartered", logo: "/banks/standard-chartered-bank.png" },
  { name: "Eastern Bank PLC", shortName: "Eastern Bank", logo: "/banks/eastern-bank.webp" },
  { name: "Sonali Bank Limited", shortName: "Sonali Bank", logo: "/banks/sonali-bank.png" },
  { name: "IFIC Bank PLC", shortName: "IFIC Bank", logo: "/banks/ific-bank.png" },
  { name: "Sammilto Islamic Bank", shortName: "Sammilto Islamic Bank", logo: "/banks/shammilito-islami-bank.jpeg" },
  { name: "Rupali Bank PLC", shortName: "Rupali Bank", logo: "/banks/rupali-bank.jpeg" },
  { name: "Karmasangsthan Bank", shortName: "Karmasangsthan Bank", logo: "/banks/karmasangsthan-bank.jpeg" },
  { name: "Shahjalal Islamic Bank PLC", shortName: "Shahjalal Islamic Bank", logo: "/banks/shahjalal-islami-bank.png" },
  { name: "BASIC Bank Limited", shortName: "Basic Bank", logo: "/banks/basic-bank.jpeg" },
  { name: "Janata Bank Limited", shortName: "Janata Bank", logo: "/banks/janata-bank.webp" },
  { name: "Probashi Kallyan Bank", shortName: "Probashi Kallyan Bank", logo: "/banks/probashi-kallyan-bank.png" },
  { name: "Union Bank PLC", shortName: "Union Bank", logo: "/banks/union-bank.png" },
  { name: "National Bank Limited", shortName: "National Bank", logo: "/banks/national-bank.webp" },
  { name: "Southeast Bank PLC", shortName: "Southeast Bank", logo: "/banks/southeast-bank.png" },
  { name: "ICB Islamic Bank Limited", shortName: "ICB Islamic Bank", logo: "/banks/icb-islamic-bank.jpeg" },
  { name: "Bangladesh Commerce Bank Limited", shortName: "Bangladesh Commerce Bank", logo: "/banks/bangladesh-commerce-bank.png" },
  { name: "First Security Islami Bank PLC", shortName: "First Security Islami Bank", logo: "/banks/first-security-islami-bank.png" },
  { name: "Bengal Commercial Bank Limited", shortName: "Bengal Commercial Bank", logo: "/banks/bengal-commercial-bank.jpeg" },
  { name: "Padma Bank PLC", shortName: "Padma Bank", logo: "/banks/padma-bank.png" },
  { name: "EXIM Bank PLC", shortName: "EXIM Bank", logo: "/banks/exim-bank.png" },
  { name: "NRB Bank PLC", shortName: "NRB Bank", logo: "/banks/nrb-bank.png" },
  { name: "Palli Sanchay Bank", shortName: "Palli Sanchay Bank", logo: "/banks/palli-sanchay-bank.jpeg" },
]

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
  const [balance, setBalance] = useState(0)
  const [cardBalance, setCardBalance] = useState(0)
  const [isLoading, setIsLoading] = useState(false)
  const [redirecting, setRedirecting] = useState(false)
  const [confirmPayment, setConfirmPayment] = useState(false)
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
    if (paymentStatus === "success") {
      const returnedAmount = searchParams.get("amount") || localStorage.getItem("paystationAmount")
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
    } else if (paymentStatus === "failed") {
      setError("পেমেন্ট সম্পন্ন হয়নি। আবার চেষ্টা করুন।")
    } else if (paymentStatus === "pending") {
      setError("Payment received. Wallet credit is being verified.")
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
    if (selectedMethod === "card") {
      // Sheba summary first; card details are entered on the payment gateway page.
      setConfirmPayment(true)
      return
    }
    if (selectedMethod === "bank") {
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
      window.location.assign(result.redirectUrl)
    } catch {
      checkoutStartedRef.current = false
      setIsLoading(false)
      setRedirecting(false)
      setError("সংযোগ করা যাচ্ছে না। আবার চেষ্টা করুন।")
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
      {confirmPayment && !redirecting && (
        <div className="fixed inset-0 z-40 flex flex-col bg-white text-[#10141c]">
          <div className="flex items-center bg-[#29a9eb] px-4 py-4 text-white">
            <button onClick={() => setConfirmPayment(false)} className="text-2xl text-white" aria-label="Back">←</button>
            <span className="ml-4 text-lg font-medium">পেমেন্ট নিশ্চিত করুন</span>
          </div>
          <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
            <div className="text-lg text-[#6b7280]">Sheba Wallet-এ যোগ হবে</div>
            <div className="text-5xl font-bold text-[#0ea5e9]">৳ {amount}</div>
            <div className="text-base text-[#374151]">পদ্ধতি: {selectedCardType || "ব্যাংক কার্ড"}</div>
            <p className="max-w-xs text-sm text-[#6b7280]">পরের পেজে কার্ডের তথ্য দিয়ে পেমেন্ট সম্পন্ন করতে হবে।</p>
          </div>
          <div className="px-6 pb-8">
            <button
              onClick={() => void startPayStationCheckout()}
              disabled={isLoading}
              className="w-full rounded-full bg-[#1FBFFF] py-4 text-lg font-semibold text-white disabled:opacity-50"
            >
              পেমেন্ট করুন
            </button>
          </div>
        </div>
      )}

      {redirecting && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-white px-6 text-center">
          <Image src="/images/sheba-headline-logo.jpeg" alt="Sheba" width={160} height={48} className="h-12 w-auto object-contain" priority />
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#38afe8]/20 border-t-[#38afe8]" aria-hidden="true" />
          <p className="text-xl font-semibold text-[#38afe8]">পেমেন্ট পেজে যাচ্ছি...</p>
          <p className="text-sm text-[#6b7280]">অনুগ্রহ করে অপেক্ষা করুন, পেজ বন্ধ করবেন না।</p>
        </div>
      )}
      <div className="flex items-center bg-white px-5 py-5">
        <button onClick={() => router.push("/")} className="text-[#38afe8]" aria-label="Back">
          <ArrowLeft size={24} />
        </button>
        {step !== 3 && <div className="ml-auto mr-auto text-lg font-medium text-[#38afe8]">Add Money</div>}
        {step !== 3 && <div className="w-6" />}
      </div>

      {step === 1 && (
  <div className="flex flex-1 flex-col overflow-y-auto bg-white px-5 pb-8 pt-6">
  <div className="flex flex-col gap-2">
  <button
  type="button"
  onClick={() => {
    handleMethodSelect("card")
    setStep(2)
  }}
  className="flex w-full items-center rounded-xl border border-[#edf0f3] bg-white px-4 py-4 text-left shadow-[0_3px_12px_rgba(20,32,51,0.05)] transition-colors hover:border-[#38afe8]"
  >
    <div className="mr-4 flex h-12 w-12 shrink-0 items-center justify-center"><Image src="/banks/card-to-sheba.png" alt="" width={48} height={48} className="h-12 w-12 object-contain" /></div>
    <div className="min-w-0 flex-1">
      <h3 className="text-base font-medium text-[#151522]">Card to Sheba</h3>
    </div>

  </button>
  <button
  type="button"
  onClick={() => {
    handleMethodSelect("bank")
    setStep(2)
  }}
  className="flex w-full items-center rounded-xl border border-[#edf0f3] bg-white px-4 py-4 text-left shadow-[0_3px_12px_rgba(20,32,51,0.05)] transition-colors hover:border-[#38afe8]"
  >
    <div className="mr-4 flex h-12 w-12 shrink-0 items-center justify-center"><Image src="/banks/bank-to-sheba.png" alt="" width={48} height={48} className="h-12 w-12 object-contain" /></div>
    <div className="min-w-0 flex-1">
      <h3 className="text-base font-medium text-[#151522]">Bank to Sheba</h3>
    </div>

  </button>
  </div>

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
              <div className="flex justify-center"><button className="mobile-button w-full max-w-sm rounded-full py-5 text-5xl font-normal" onClick={handleAmountNext}>Next</button></div>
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
              <div className="flex justify-center"><button className="mobile-button w-full max-w-sm rounded-full py-5 text-5xl font-normal" onClick={handleAmountNext}>Next</button></div>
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
