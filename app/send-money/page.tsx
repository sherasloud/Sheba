"use client"

import { useState, useEffect, useRef } from "react"
import { ArrowLeft } from "lucide-react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import VerificationRequired from "@/components/verification-required"
import { VerifiedBadge } from "@/components/verified-badge"
import {
  getProfileByPhone,
  updateBalance,
  subscribeToBalanceUpdates,
  recordTransaction,
  supabaseSendMoney
} from "@/lib/supabase/data-service"
import { ErrorBoundary } from "@/components/error-boundary"

function SendMoneyContent() {
  // Play notification sound
  const playNotificationSound = () => {
    try {
      const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)()
      const oscillator = audioContext.createOscillator()
      const gainNode = audioContext.createGain()
      
      oscillator.connect(gainNode)
      gainNode.connect(audioContext.destination)
      
      oscillator.frequency.value = 800
      oscillator.type = 'sine'
      
      gainNode.gain.setValueAtTime(0.3, audioContext.currentTime)
      gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5)
      
      oscillator.start(audioContext.currentTime)
      oscillator.stop(audioContext.currentTime + 0.5)
    } catch (err) {
      console.error('[v0] Sound not available')
    }
  }

  const [phoneNumber, setPhoneNumber] = useState("")
  const [step, setStep] = useState(1)
  const [amount, setAmount] = useState("")
  const [pin, setPin] = useState("")
  const [error, setError] = useState("")
  const [success, setSuccess] = useState(false)
  const [balance, setBalance] = useState(0)
  const [checkoutFee, setCheckoutFee] = useState(0)
  const [checkoutTotal, setCheckoutTotal] = useState(0)
  const [isVerified, setIsVerified] = useState(false)
  const [recipientName, setRecipientName] = useState("")
  const [isTransferring, setIsTransferring] = useState(false)
  const [transactionId, setTransactionId] = useState("")
  const [senderPhone, setSenderPhone] = useState("")
  const [recipientVerified, setRecipientVerified] = useState(false)
  const transferSubmittedRef = useRef(false)
  const transferIdempotencyKeyRef = useRef<string | null>(null)

  const searchParams = useSearchParams()
  const recipient = searchParams.get("recipient")
  const name = searchParams.get("name")
  const fromQR = searchParams.get("from") === "qr_scan"
  const initialStep = searchParams.get("step")

  const loadBalance = async () => {
    const currentPhone = localStorage.getItem("phoneNumber")
    if (!currentPhone) return

    try {
      // Fetch balance through the MongoDB-backed API
      const response = await fetch('/api/user-profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: currentPhone }),
      })

      if (response.ok) {
        const data = await response.json()
        if (data.user) {
          const bal = Number(data.user.balance) || 0
          setBalance(bal)
          localStorage.setItem(`userBalance_${currentPhone}`, bal.toString())
          localStorage.setItem("userBalance", bal.toString())
        } else {
          setBalance(0)
        }
      } else {
        setBalance(0)
      }
    } catch (error) {
      console.error('[v0] Error fetching balance from Neon:', error)
      setBalance(0)
    }
  }

  useEffect(() => {
    const userData = localStorage.getItem("userData")
    const storedVerified = localStorage.getItem("isVerified")
    const currentPhone = localStorage.getItem("phoneNumber")

    if (currentPhone) {
      setSenderPhone(currentPhone)
    }

    if (userData) {
      const user = JSON.parse(userData)
      setIsVerified(user.isVerified || false)
    } else if (storedVerified) {
      setIsVerified(storedVerified === "true")
    }

    loadBalance()

    // Subscribe to realtime balance updates from Supabase
    let unsubscribe: (() => void) | null = null
    if (currentPhone) {
      unsubscribe = subscribeToBalanceUpdates(currentPhone, (newBalance) => {
        setBalance(newBalance)
      })
    }

    if (fromQR && recipient && name) {
      setPhoneNumber(recipient)
      setRecipientName(name)
      setStep(2)
    }

    return () => {
      if (unsubscribe) unsubscribe()
    }
  }, [recipient, name, fromQR, initialStep])

  useEffect(() => {
    setError("")
  }, [phoneNumber, amount, pin])

  const handleNextStep = async () => {
    if (step === 1) {
      if (phoneNumber.length !== 11 || !/^\d+$/.test(phoneNumber)) {
        setError("সঠিক ১১ সংখ্যার ফোন নম্বর দিন")
        return
      }

      // Check if recipient exists in Neon database
      try {
        const response = await fetch('/api/user-profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: phoneNumber }),
        })
        
        if (response.ok) {
          const data = await response.json()
          if (data.user?.fullName) {
            setRecipientName(data.user.fullName)
            console.log('[v0] Recipient name from Neon:', data.user.fullName)
          } else {
            setRecipientName(`ব্যবহারকারী ${phoneNumber.slice(-4)}`)
          }
        } else {
          setRecipientName(`ব্যবহারকারী ${phoneNumber.slice(-4)}`)
        }
        setRecipientVerified(true)
      } catch (error) {
        console.error("[v0] Error fetching recipient:", error)
        setRecipientName(`ব্যবহারকারী ${phoneNumber.slice(-4)}`)
        setRecipientVerified(false)
      }

      setStep(2)
    } else if (step === 2) {
      if (!amount || isNaN(Number(amount)) || Number(amount) <= 0) {
        setError("সঠিক পরিমাণ দিন")
        return
      }

      // Refresh balance from Neon before checking
      await loadBalance()

      // Fetch sender profile from Neon to check account type and calculate commission
      let totalDebit = Number(amount)
      try {
        const response = await fetch('/api/user-profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: senderPhone }),
        })
        
        if (response.ok) {
          const data = await response.json()
          const senderProfile = data.user
          
          // Calculate commission if State account (5 BDT per 1000 BDT)
          if (senderProfile?.accountType === "state") {
            const commission = Math.ceil(Number(amount) / 1000) * 5
            totalDebit = Number(amount) + commission
          }
        }
      } catch (error) {
        console.error('[v0] Error fetching sender profile:', error)
      }

      // Check if sufficient balance
      if (totalDebit > balance) {
        setError(`অপর্যাপ্ত ব্যালেন্স! প্রয়োজন: ৳ ${totalDebit.toLocaleString()}, আপনার ব্যালেন্স: ৳ ${balance.toLocaleString()}`)
        return
      }

      setCheckoutFee(totalDebit - Number(amount))
      setCheckoutTotal(totalDebit)
      setStep(3)
    }
  }

  const handleBackStep = () => {
    if (step > 1) {
      setStep(step - 1)
    }
  }

  const handleSendMoney = async () => {
    if (pin.length !== 6 || !/^\d+$/.test(pin)) {
      setError("৬ সংখ্যার পিন দিন")
      return
    }

    if (transferSubmittedRef.current) return
    transferSubmittedRef.current = true
    setIsTransferring(true)
    setError("")

    try {
      // Verify PIN from Neon database via API
      try {
        const trimmedPhone = senderPhone.trim()
        console.log("[v0] PIN verification request:", { phone: trimmedPhone, pin: pin ? "provided" : "missing" })
        
        const pinResponse = await fetch('/api/verify-pin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: trimmedPhone, pin }),
        })

        const pinData = await pinResponse.json()
        console.log("[v0] PIN verification response:", { 
          status: pinResponse.status, 
          verified: pinData.verified,
          message: pinData.message,
          success: pinData.success
        })

        if (!pinData.verified || !pinResponse.ok) {
          setError(pinData.message || "ভুল পিন। আবার চেষ্টা করুন।")
          transferSubmittedRef.current = false
          setIsTransferring(false)
          return
        }
      } catch (error) {
        console.error('[v0] Error verifying PIN:', error)
        setError("পিন যাচাইকরণ ব্যর্থ হয়েছে। আবার চেষ্টা করুন।")
        transferSubmittedRef.current = false
        setIsTransferring(false)
        return
      }

      const idempotencyKey = transferIdempotencyKeyRef.current ?? crypto.randomUUID()
      transferIdempotencyKeyRef.current = idempotencyKey
      const txnResponse = await fetch('/api/send-money', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({
          senderPhone,
          receiverPhone: phoneNumber,
          amount: Number(amount),
          pin,
        }),
      })

      const result = await txnResponse.json()
      console.log("[v0] Transaction result:", result)

      if (result.success) {
        transferIdempotencyKeyRef.current = null
        const txnId = result.transaction?.reference || `TXN${Date.now()}`
        setTransactionId(txnId)
        // The transfer is already committed. Show success immediately; these
        // follow-up tasks must never replace it with a fake server error.
        setSuccess(true)

        void recordTransaction(senderPhone, phoneNumber, Number(amount), "send_money", txnId).catch((error) => {
          console.error("[v0] Transaction history recording failed:", error)
        })
        void loadBalance().catch((error) => {
          console.error("[v0] Balance refresh failed after successful transfer:", error)
        })
        window.dispatchEvent(new CustomEvent("newTransaction", {
          detail: { type: "send_money", amount: Number(amount), to: phoneNumber },
        }))
      } else {
        transferSubmittedRef.current = false
        setError(result.error || "লেনদেন ব্যর্থ হয়েছে। আবার চেষ্টা করুন।")
      }
    } catch {
      transferSubmittedRef.current = false
      setError("সার্ভারে সমস্যা। আবার চেষ্টা করুন।")
    } finally {
      setIsTransferring(false)
    }
  }

  if (success) {
    // Play sound immediately
    playNotificationSound()

    return (
      <div className="mobile-page">
        <div className="mobile-header">
          <Link href="/" className="mr-4 touch-manipulation">
            <ArrowLeft size={24} />
          </Link>
          <div className="text-lg font-medium">Send Money</div>
        </div>

        <div className="mobile-content flex flex-col items-center justify-center">
          <div className="w-16 h-16 bg-[#29a9eb] rounded-full flex items-center justify-center mb-6">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none">
              <path d="M20 6L9 17L4 12" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>

          <h2 className="text-xl font-bold mb-2">সফল!</h2>
          <p className="text-gray-600 mb-4 text-center">টাকা সফলভাবে পাঠানো হয়েছে</p>

          <div className="bg-gray-100 w-full rounded-lg p-4 mb-6">
            <div className="flex justify-between mb-2 text-sm">
              <span className="text-gray-600">পরিমাণ:</span>
              <span className="font-bold">৳ {Number(amount).toLocaleString()}</span>
            </div>
  <div className="flex justify-between mb-2 text-sm items-center">
    <span className="text-gray-600">প্রাপক:</span>
    <div className="flex items-center gap-2">
      <span className="font-bold">{recipientName || phoneNumber}</span>
      <VerifiedBadge isVerified={recipientVerified} size="sm" />
    </div>
  </div>
            <div className="flex justify-between mb-2 text-sm">
              <span className="text-gray-600">ফোন:</span>
              <span className="font-bold">{phoneNumber}</span>
            </div>
            <div className="flex justify-between mb-2 text-sm">
              <span className="text-gray-600">আপনার নতুন ব্যালেন্স:</span>
              <span className="font-bold text-green-600">৳ {balance.toLocaleString()}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-600">Transaction ID:</span>
              <span className="font-bold text-xs">{transactionId}</span>
            </div>
          </div>

          <Link href="/inbox" className="mobile-button">
            লেনদেনের ইতিহাস দেখুন
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="mobile-page">
      <div className="mobile-header">
        <Link href="/" className="mr-4 touch-manipulation">
          <ArrowLeft size={24} />
        </Link>
        <div className="text-lg font-medium">Send Money</div>
      </div>

      {step === 1 && (
        <div className="mobile-content bg-white flex flex-col items-center justify-start px-0 pt-2">
          {/* Header */}
          <div className="text-center mb-3 pt-2">
            <p className="text-base font-bold text-sky-500">Number দিন</p>
          </div>

          {/* Phone Display Dots */}
          <div className="text-center mb-6">
            <div className="flex justify-center gap-3">
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => (
                <div
                  key={i}
                  className="w-7 h-7 rounded bg-sky-500 flex items-center justify-center text-white font-bold text-xs transition-all"
                >
                  {phoneNumber[i] ? phoneNumber[i] : ''}
                </div>
              ))}
            </div>
          </div>

          {/* Number Keypad Grid */}
          <div className="flex flex-col items-center justify-center gap-3">
            {/* Rows 1-3 (1-9) */}
            <div className="grid grid-cols-3 gap-3">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
                <button
                  key={num}
                  onClick={() => phoneNumber.length < 11 && setPhoneNumber(phoneNumber + num.toString())}
                  className="w-16 h-16 rounded-2xl text-3xl font-bold text-sky-500 bg-gray-100 hover:bg-gray-200 active:scale-90 transition-all disabled:opacity-50"
                  disabled={phoneNumber.length >= 11}
                >
                  {num}
                </button>
              ))}
            </div>

            {/* Row with 0 (centered) and Delete */}
            <div className="flex gap-3 justify-center items-center w-fit">
              <div className="w-16"></div>
              <button
                onClick={() => phoneNumber.length < 11 && setPhoneNumber(phoneNumber + '0')}
                className="w-16 h-16 rounded-2xl text-3xl font-bold text-sky-500 bg-gray-100 hover:bg-gray-200 active:scale-90 transition-all disabled:opacity-50 mb-3"
                disabled={phoneNumber.length >= 11}
              >
                0
              </button>
              <button 
                className="w-16 h-16 rounded-2xl bg-gray-100 hover:bg-gray-200 active:scale-90 transition-all flex items-center justify-center"
                onClick={() => setPhoneNumber(phoneNumber.slice(0, -1))}
              >
                <ArrowLeft size={20} />
              </button>
            </div>
          </div>

          {/* Error Message */}
          {error && <div className="text-red-500 mb-4 text-sm text-center">{error}</div>}

          {/* Continue Button */}
          <button 
            className="w-4/5 mx-auto py-3 mb-4 bg-[#1FBFFF] text-white rounded-full font-bold text-base hover:bg-blue-500 active:scale-95 transition-all disabled:opacity-50"
            onClick={handleNextStep}
            disabled={phoneNumber.length !== 11}
          >
            সামনে যান
          </button>

          {/* Delete Button */}
          <button 
            className="w-4/5 mx-auto py-2 bg-gray-300 text-gray-700 rounded-full font-medium text-sm hover:bg-gray-400 active:scale-95 transition-all mb-4"
            onClick={() => setPhoneNumber(phoneNumber.slice(0, -1))}
          >
            মুছে ফেলুন
          </button>
        </div>
      )}

  {step === 2 && (
  <div className="mobile-content bg-white flex flex-col items-center justify-center">
    {/* Header with decorative lines */}
    <div className="text-center mb-4 pt-2">
      <p className="text-4xl font-bold text-sky-500">Amount দিন</p>
    </div>

    {/* Send to info */}
    <div className="text-center mb-4">
      <p className="text-gray-600 text-sm">Send to: <span className="font-bold text-sky-500">{recipientName || phoneNumber}</span></p>
    </div>

    {/* Display current amount */}
    {amount && (
      <div className="text-center mb-6 py-4 bg-sky-50 rounded-lg">
        <p className="text-gray-600 text-xs mb-1">Amount</p>
        <p className="text-4xl font-bold text-sky-500">৳ {Number(amount).toLocaleString()}</p>
      </div>
    )}

    {/* Number Keypad */}
    <div className="flex-1 flex flex-col items-center justify-center gap-2 py-4">
      <div className="grid grid-cols-3 gap-2 w-fit">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
          <button
            key={num}
            onClick={() => setAmount(amount + num.toString())}
            className="w-20 h-20 rounded-xl text-4xl font-bold text-sky-500 bg-gray-100 hover:bg-gray-200 active:scale-90 transition-all"
          >
            {num}
          </button>
        ))}
        <button
          onClick={() => setAmount(amount + '0')}
          className="w-20 h-20 rounded-xl text-4xl font-bold text-sky-500 bg-gray-100 hover:bg-gray-200 active:scale-90 transition-all"
        >
          0
        </button>
        <button
          onClick={() => setAmount(amount.slice(0, -1))}
          className="w-20 h-20 rounded-xl bg-gray-100 hover:bg-gray-200 active:scale-90 transition-all flex items-center justify-center"
        >
          <ArrowLeft size={20} />
        </button>
      </div>
    </div>

    {error && <div className="text-red-500 mb-4 text-sm text-center">{error}</div>}

    {/* Action buttons */}
    <div className="w-full flex justify-center">
      <div className="flex gap-3 mt-4 mb-6 w-full max-w-xs">
        <button 
          className="flex-1 py-3 px-4 bg-gray-300 text-gray-700 rounded-full font-medium hover:bg-gray-400 active:scale-95 transition-all"
          onClick={() => setStep(1)}
        >
          ফিরে যান
        </button>
        <button 
          className={`flex-1 py-4 px-4 rounded-full font-bold text-white active:scale-95 transition-all ${
            amount && Number(amount) > 0
              ? 'bg-sky-500 hover:bg-sky-600'
              : 'bg-gray-400 cursor-not-allowed'
          }`}
          onClick={handleNextStep}
          disabled={!amount || Number(amount) === 0}
        >
          পরবর্তী
        </button>
      </div>
    </div>
  </div>
)}

      {step === 3 && (
  <div className="mobile-content bg-white flex flex-col items-center justify-center">
    {/* Header */}
    <div className="text-center mb-4 pt-2">
      <p className="text-4xl font-bold text-sky-500">PIN দিন</p>
    </div>

    {/* PIN Display Dots */}
    <div className="text-center mb-8">
      <div className="flex justify-center gap-3">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            className="w-10 h-10 rounded-lg bg-[#1FBFFF] flex items-center justify-center text-white font-bold text-lg transition-all"
          >
            {pin[i] ? '•' : ''}
          </div>
        ))}
      </div>
    </div>

          {/* Number Keypad Grid */}
          <div className="flex-1 flex flex-col items-center justify-center gap-2 py-8">
            {/* Grid layout for all 11 buttons */}
            <div className="grid grid-cols-3 gap-2 w-fit">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
                <button
                  key={num}
                  onClick={() => pin.length < 6 && setPin(pin + num.toString())}
                  className="w-20 h-20 rounded-2xl text-4xl font-bold text-[#1FBFFF] bg-gray-100 hover:bg-gray-200 active:scale-90 transition-all disabled:opacity-50"
                  disabled={pin.length >= 6}
                >
                  {num}
                </button>
              ))}
              <button
                onClick={() => pin.length < 6 && setPin(pin + '0')}
                className="w-20 h-20 rounded-2xl text-4xl font-bold text-[#1FBFFF] bg-gray-100 hover:bg-gray-200 active:scale-90 transition-all disabled:opacity-50"
                disabled={pin.length >= 6}
              >
                0
              </button>
              <button
                onClick={() => setPin(pin.slice(0, -1))}
                className="w-20 h-20 rounded-2xl bg-gray-100 hover:bg-gray-200 active:scale-90 transition-all flex items-center justify-center"
              >
                <ArrowLeft size={24} />
              </button>
            </div>
          </div>

    {/* Action Buttons */}
    {error && <div className="text-red-500 mb-4 text-sm text-center">{error}</div>}

    <div className="flex gap-3 mt-4 mb-6 w-full max-w-md px-4">
      <button 
        className="flex-1 py-3 px-4 bg-gray-300 text-gray-700 rounded-full font-medium hover:bg-gray-400 active:scale-95 transition-all"
        onClick={() => setStep(2)}
      >
        ফিরে যান
      </button>
      <button 
        className={`flex-1 py-4 px-4 rounded-full font-bold text-white active:scale-95 transition-all ${
          pin.length === 6
            ? 'bg-sky-500 hover:bg-sky-600'
            : 'bg-gray-400 cursor-not-allowed'
        }`}
        onClick={() => { if (pin.length === 6) { setError(""); setStep(4) } else setError("৬ সংখ্যার পিন দিন") }}
        disabled={pin.length !== 6 || isTransferring}
      >
        পরবর্তী
      </button>
    </div>

    {/* Delete Button */}
    <button 
      className="w-4/5 mx-auto py-3 bg-gray-300 text-gray-700 rounded-full font-medium hover:bg-gray-400 active:scale-95 transition-all mb-4"
      onClick={() => setPin(pin.slice(0, -1))}
    >
      মুছে ফেলুন
    </button>
  </div>
)}

{step === 4 && (
  <div className="mobile-content bg-white flex flex-col items-center justify-center">
    <div className="text-center mb-4 pt-2">
      <h1 className="text-2xl font-bold text-sky-500">Checkout</h1>
      <p className="text-gray-600 mt-1 text-sm">পাঠানোর আগে তথ্যগুলো দেখে নিন</p>
    </div>

    <div className="bg-gray-100 w-full max-w-md rounded-lg p-4 mb-4">
      <div className="flex justify-between mb-2 text-sm">
        <span className="text-gray-600">প্রাপক:</span>
        <span className="font-bold">{recipientName || phoneNumber}</span>
      </div>
      <div className="flex justify-between mb-2 text-sm">
        <span className="text-gray-600">ফোন:</span>
        <span className="font-bold">{phoneNumber}</span>
      </div>
      <div className="flex justify-between mb-2 text-sm">
        <span className="text-gray-600">পরিমাণ:</span>
        <span className="font-bold">৳ {Number(amount).toLocaleString()}</span>
      </div>
      <div className="flex justify-between mb-2 text-sm">
        <span className="text-gray-600">চার্জ:</span>
        <span className="font-bold">৳ {checkoutFee.toLocaleString()}</span>
      </div>
      <div className="flex justify-between mb-2 text-sm border-t pt-2">
        <span className="text-gray-600">মোট কাটা হবে:</span>
        <span className="font-bold">৳ {checkoutTotal.toLocaleString()}</span>
      </div>
      <div className="flex justify-between text-sm">
        <span className="text-gray-600">পাঠানোর পর ব্যালেন্স:</span>
        <span className="font-bold text-green-600">৳ {(balance - checkoutTotal).toLocaleString()}</span>
      </div>
    </div>

    {error && <div className="text-red-500 mb-3 text-sm text-center">{error}</div>}

    <div className="flex gap-3 mt-4 mb-6 w-full max-w-md px-4">
      <button
        className="flex-1 py-3 px-4 bg-gray-300 text-gray-700 rounded-full font-medium hover:bg-gray-400 active:scale-95 transition-all"
        onClick={() => setStep(3)}
        disabled={isTransferring}
      >
        ফিরে যান
      </button>
      <button
        className="flex-1 py-4 px-4 rounded-full font-bold text-white bg-sky-500 hover:bg-sky-600 active:scale-95 transition-all disabled:bg-gray-400"
        onClick={handleSendMoney}
        disabled={isTransferring}
      >
        {isTransferring ? "প্রক্রিয়াকরণ..." : "নিশ্চিত করে পাঠান"}
      </button>
    </div>
  </div>
)}
    </div>
  )
}

export default function SendMoneyPage() {
  return (
    <ErrorBoundary>
      <SendMoneyContent />
    </ErrorBoundary>
  )
}
