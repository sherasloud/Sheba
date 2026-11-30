"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { useRouter, useSearchParams } from "next/navigation"

export default function OTPContent() {
  const [otp, setOtp] = useState(["", "", "", "", "", ""])
  const [error, setError] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [isSendingOtp, setIsSendingOtp] = useState(false)
  const [timeLeft, setTimeLeft] = useState(120)

  const inputRefs = useRef<(HTMLInputElement | null)[]>([])
  const initialOtpRequestedRef = useRef(false)
  const router = useRouter()
  const searchParams = useSearchParams()
  const phoneNumber = searchParams.get("phone") || ""



  useEffect(() => {
    if (timeLeft <= 0) return
    const timer = setTimeout(() => setTimeLeft(timeLeft - 1), 1000)
    return () => clearTimeout(timer)
  }, [timeLeft])

  const handleInputChange = (index: number, value: string) => {
    if (!/^\d*$/.test(value)) return

    const digits = value.slice(0, 6)
    const newOtp = [...otp]
    if (digits.length > 1) {
      const startIndex = digits.length === 6 ? 0 : index
      digits.split("").forEach((digit, digitIndex) => {
        if (startIndex + digitIndex < 6) newOtp[startIndex + digitIndex] = digit
      })
      setOtp(newOtp)
      inputRefs.current[Math.min(startIndex + digits.length, 5)]?.focus()
    } else {
      newOtp[index] = digits
      setOtp(newOtp)
      if (digits && index < 5) inputRefs.current[index + 1]?.focus()
    }

    setError("")
  }

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !otp[index] && index > 0) {
      inputRefs.current[index - 1]?.focus()
    }
  }

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault()
    const text = e.clipboardData.getData("text")
    const digits = text.replace(/\D/g, "").slice(0, 6)
    if (digits.length === 6) {
      setOtp(digits.split(""))
    }
  }

  const resendOTP = async () => {
    setError("")
    try {
      const res = await fetch("/api/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phoneNumber }),
      })
      const result = await res.json()
      if (!res.ok || !result.success) {
        setError(result.message || "OTP পাঠানো যায়নি। আবার চেষ্টা করুন।")
        return
      }
      setTimeLeft(120)
    } catch {
      setError("নেটওয়ার্ক ত্রুটি। আবার চেষ্টা করুন।")
    }
  }

  const verifyOTP = useCallback(async (otpValue: string) => {
    if (otpValue.length !== 6) {
      setError("সম্পূর্ণ OTP লিখুন")
      return
    }

    setIsLoading(true)
    setError("")
    try {
      const response = await fetch("/api/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phoneNumber, otp: otpValue }),
      })

      const result = await response.json()
      if (response.ok && result.success) {
        setOtp(["", "", "", "", "", ""])

        if (typeof window !== "undefined") {
          sessionStorage.setItem("phoneNumber", phoneNumber)
          localStorage.setItem("phoneNumber", phoneNumber)
        }

        if (result.exists) {
          router.push(`/pin?phone=${encodeURIComponent(phoneNumber)}`)
        } else {
          sessionStorage.setItem("isNewUser", "true")
          localStorage.setItem("isNewUser", "true")
          router.push(`/onboarding?phone=${encodeURIComponent(phoneNumber)}`)
        }
      } else {
        setError(result.message || "OTP যাচাইকরণ ব্যর্থ হয়েছে")
        setIsLoading(false)
      }
    } catch (err) {
      setError("নেটওয়ার্ক ত্রুটি: " + (err instanceof Error ? err.message : "অজানা ত্রুটি"))
      setIsLoading(false)
    }
  }, [phoneNumber, router])

  useEffect(() => {
    if (!phoneNumber) return

    const controller = new AbortController()
    const otpOptions = {
      otp: { transport: ["sms"] },
      signal: controller.signal,
    } as unknown as CredentialRequestOptions

    if ("OTPCredential" in window && navigator.credentials) {
      navigator.credentials.get(otpOptions)
        .then((credential) => {
          const code = (credential as (Credential & { code?: string }) | null)?.code
          if (controller.signal.aborted || !code || !/^\d{6}$/.test(code)) return
          setOtp(code.split(""))
          void verifyOTP(code)
        })
        .catch((error: unknown) => {
          if (error instanceof Error && error.name !== "AbortError") {
            console.error("[v0] Android OTP autofill failed:", error.message)
          }
        })
    }

    const sendInitialOTP = async () => {
      if (initialOtpRequestedRef.current) return
      initialOtpRequestedRef.current = true
      setIsSendingOtp(true)
      setError("")
      try {
        const response = await fetch("/api/send-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone: phoneNumber }),
        })
        const result = await response.json()
        if (!response.ok || !result.success) {
          setError(result.message || "OTP পাঠানো যায়নি। আবার চেষ্টা করুন।")
        }
      } catch {
        setError("নেটওয়ার্ক ত্রুটি। আবার চেষ্টা করুন।")
      } finally {
        setIsSendingOtp(false)
      }
    }

    void sendInitialOTP()
    return () => controller.abort()
  }, [phoneNumber, verifyOTP])

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins}:${secs.toString().padStart(2, "0")}`
  }



  return (
    <div className="h-[100dvh] w-full overflow-hidden bg-white px-5 py-4 text-[#142033]">
      <div className="relative flex h-full min-h-0 w-full flex-col">
        <div className="flex items-center pt-2">
          <button onClick={() => router.push("/enter-phone")} className="flex h-10 w-10 items-center justify-center text-[#142033]" aria-label="Back">
            <svg className="h-7 w-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col items-center px-2 pb-5 pt-3">
          <img src="/images/sheba-headline-logo.jpeg" alt="সেবা" className="mb-4 h-12 w-auto object-contain mix-blend-screen" />
          <div className="mb-4 w-full text-left">
            <h1 className="text-3xl font-bold tracking-tight text-[#142033]">Verification Code</h1>
            <p className="mt-3 text-sm text-[#8d929d]">Enter the 6 digit code sent to your phone number</p>
          </div>

          <div className="mb-4 flex w-full items-center justify-between rounded-2xl bg-[#f4f5f7] px-4 py-3">
            <div>
              <p className="text-xs text-[#9a9da5]">Verification code sent to</p>
              <p className="mt-1 text-base font-medium">{phoneNumber || "Phone number"}</p>
            </div>
            <button type="button" onClick={() => router.push("/enter-phone")} className="text-xl text-[#142033]" aria-label="Edit phone number">✎</button>
          </div>

          {isSendingOtp && <p className="mb-3 text-sm text-[#8d929d]">OTP পাঠানো হচ্ছে…</p>}

          <div className="flex w-full justify-between gap-3">
            {otp.map((digit, index) => (
              <input
                key={index}
                ref={(el) => { inputRefs.current[index] = el }}
                type="text"
                inputMode="numeric"
                autoComplete={index === 0 ? "one-time-code" : "off"}
                maxLength={6}
                pattern="[0-9]*"
                aria-label={`OTP digit ${index + 1}`}
                value={digit}
                onChange={(e) => handleInputChange(index, e.target.value)}
                onKeyDown={(e) => handleKeyDown(index, e)}
                onPaste={handlePaste}
                className="h-16 w-full rounded-xl border border-[#e3e5ea] bg-[#f4f5f7] text-center text-2xl font-bold text-[#142033] outline-none focus:border-[#5c5be5] focus:bg-white"
                disabled={isLoading}
              />
            ))}
          </div>

          {error && <p className="mt-4 text-center text-sm text-red-500">{error}</p>}

          <div className="mt-5 text-center">
            <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#38afe8] text-xs text-[#8d929d]">
              {timeLeft > 0 ? formatTime(timeLeft) : "00:00"}
            </div>
            {timeLeft > 0 ? (
              <p className="text-sm text-[#8d929d]">Resend code</p>
            ) : (
              <button onClick={resendOTP} className="text-sm font-medium text-[#38afe8] underline">Resend code</button>
            )}
          </div>

          <button
            onClick={() => verifyOTP(otp.join(""))}
            disabled={otp.some((digit) => digit === "") || isLoading}
            className="mt-auto w-full rounded-xl bg-[#38afe8] px-6 py-4 text-base font-semibold text-white transition hover:bg-[#249bd4] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isLoading ? "Verifying..." : "Verify code"}
          </button>
        </div>
      </div>

      {isLoading && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 flex flex-col items-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500 mb-4"></div>
            <p className="text-gray-800 font-semibold">OTP যাচাই হচ্ছে...</p>
          </div>
        </div>
      )}
    </div>
  )
}
