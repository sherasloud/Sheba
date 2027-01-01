"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { useRouter, useSearchParams } from "next/navigation"

const OTP_LENGTH = 6
const RESEND_SECONDS = 120

type ApiResult = { success?: boolean; exists?: boolean; message?: string }

/**
 * How the code gets in. On Android it can never be typed:
 * - app: the Sheba Android app shows Google's SMS consent dialog and passes the code to this page
 * - browser: Chrome shows the same Google consent through WebOTP
 * - autofill: no consent available (older app versions); only Android's "Autofill code from messages" works
 * - typed: iPhone and desktop
 */
type CodeSource = "app" | "browser" | "autofill" | "typed"

type ShebaWindow = Window & { ShebaSms?: { start: () => void } }

function detectCodeSource(): CodeSource {
  if (!/Android/i.test(navigator.userAgent)) return "typed"
  if (typeof (window as ShebaWindow).ShebaSms?.start === "function") return "app"
  if ("OTPCredential" in window && navigator.credentials) return "browser"
  return "autofill"
}

async function postJson(url: string, body: Record<string, string>) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  let data: ApiResult = {}
  try {
    data = (await res.json()) as ApiResult
  } catch {
    // response had no JSON body
  }
  return { ok: res.ok && data.success === true, data }
}

export default function OTPContent() {
  const [otp, setOtp] = useState("")
  const [isVerifying, setIsVerifying] = useState(false)
  const [isSending, setIsSending] = useState(false)
  const [timeLeft, setTimeLeft] = useState(RESEND_SECONDS)
  const [error, setError] = useState("")
  const [isFocused, setIsFocused] = useState(false)
  const [codeSource, setCodeSource] = useState<CodeSource | null>(null)
  const isConsent = codeSource === "app" || codeSource === "browser"
  const [consentRefused, setConsentRefused] = useState(false)

  const inputRef = useRef<HTMLInputElement>(null)
  const initialOtpRequestedRef = useRef(false)
  const isVerifyingRef = useRef(false)
  const consentRequestRef = useRef<AbortController | null>(null)

  const router = useRouter()
  const searchParams = useSearchParams()
  const phoneNumber = searchParams.get("phone") || ""

  // No phone number in the URL: send the person back to enter one.
  useEffect(() => {
    if (!phoneNumber) router.replace("/enter-phone")
  }, [phoneNumber, router])

  // Resend countdown.
  useEffect(() => {
    if (timeLeft <= 0) return
    const timer = setTimeout(() => setTimeLeft((t) => t - 1), 1000)
    return () => clearTimeout(timer)
  }, [timeLeft])

  const sendOtp = useCallback(async () => {
    setIsSending(true)
    setError("")
    try {
      const { ok } = await postJson("/api/send-otp", { phone: phoneNumber })
      if (ok) {
        setTimeLeft(RESEND_SECONDS)
      } else {
        setTimeLeft(0)
        setError("কোড পাঠানো যায়নি। আবার পাঠান বাটনে চাপুন।")
      }
    } catch {
      setTimeLeft(0)
      setError("ইন্টারনেট সংযোগে সমস্যা হয়েছে। আবার চেষ্টা করুন।")
    } finally {
      setIsSending(false)
    }
  }, [phoneNumber])

  const verifyOTP = useCallback(
    async (otpValue: string) => {
      if (otpValue.length !== OTP_LENGTH || isVerifyingRef.current) return

      isVerifyingRef.current = true
      setIsVerifying(true)
      setError("")

      try {
        const { ok, data } = await postJson("/api/verify-otp", {
          phone: phoneNumber,
          otp: otpValue,
        })

        if (!ok) {
          // Reset the loading overlay so the user can retry.
          isVerifyingRef.current = false
          setIsVerifying(false)
          setError(data.message || "কোডটি সঠিক নয়। আবার চেষ্টা করুন।")
          setOtp("")
          inputRef.current?.focus()
          return
        }

        sessionStorage.setItem("phoneNumber", phoneNumber)
        localStorage.setItem("phoneNumber", phoneNumber)

        if (data.exists) {
          router.push(`/pin?phone=${encodeURIComponent(phoneNumber)}`)
        } else {
          sessionStorage.setItem("isNewUser", "true")
          localStorage.setItem("isNewUser", "true")
          router.push(`/onboarding?phone=${encodeURIComponent(phoneNumber)}`)
        }
        // Keep the overlay up while the next page loads.
        return
      } catch {
        setError("ইন্টারনেট সংযোগে সমস্যা হয়েছে। আবার চেষ্টা করুন।")
        setOtp("")
      }

      isVerifyingRef.current = false
      setIsVerifying(false)
    },
    [phoneNumber, router],
  )

  const acceptCode = useCallback(
    (code: string) => {
      if (!/^\d{6}$/.test(code)) {
        setConsentRefused(true)
        return
      }
      setOtp(code)
      void verifyOTP(code)
    },
    [verifyOTP],
  )

  // Chrome: ask Google for the SMS code. Only one request may be open at a time.
  const listenInBrowser = useCallback(() => {
    consentRequestRef.current?.abort()
    const controller = new AbortController()
    consentRequestRef.current = controller

    navigator.credentials
      .get({ otp: { transport: ["sms"] }, signal: controller.signal } as unknown as CredentialRequestOptions)
      .then((credential) => {
        if (!controller.signal.aborted) acceptCode((credential as (Credential & { code?: string }) | null)?.code ?? "")
      })
      .catch(() => {
        if (!controller.signal.aborted) setConsentRefused(true)
      })
  }, [acceptCode])

  // Sheba Android app: it answers with "listening", then "code", or "failed".
  useEffect(() => {
    const onMessage = (event: Event) => {
      const detail = (event as CustomEvent<{ type?: string; code?: string }>).detail
      if (detail?.type === "listening") void sendOtp()
      else if (detail?.type === "code") acceptCode(detail.code ?? "")
      else if (detail?.type === "failed") setConsentRefused(true)
    }
    window.addEventListener("sheba-sms", onMessage)
    return () => window.removeEventListener("sheba-sms", onMessage)
  }, [acceptCode, sendOtp])

  // The consent dialog only appears for an SMS that arrives after listening started, so listen first.
  const requestCode = useCallback(() => {
    setConsentRefused(false)
    const source = detectCodeSource()
    if (source === "app") {
      ;(window as ShebaWindow).ShebaSms?.start() // the SMS is sent once the app reports "listening"
      return
    }
    if (source === "browser") listenInBrowser()
    void sendOtp()
  }, [listenInBrowser, sendOtp])

  // Send the first code once per visit.
  useEffect(() => {
    if (!phoneNumber || initialOtpRequestedRef.current) return
    initialOtpRequestedRef.current = true
    setCodeSource(detectCodeSource())
    requestCode()
  }, [phoneNumber, requestCode])

  useEffect(() => () => consentRequestRef.current?.abort(), [])

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, "").slice(0, OTP_LENGTH)
    // Autofill delivers all six digits at once. Anything less came from a keyboard.
    if (codeSource === "autofill" && digits.length !== OTP_LENGTH) return
    setOtp(digits)
    setError("")
    if (digits.length === OTP_LENGTH) void verifyOTP(digits)
  }

  const handleResend = () => {
    setOtp("")
    inputRef.current?.focus()
    requestCode()
  }

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins}:${secs.toString().padStart(2, "0")}`
  }

  const activeIndex = Math.min(otp.length, OTP_LENGTH - 1)
  const hasError = error !== ""

  if (!phoneNumber) return null

  return (
    <div className="h-[100dvh] w-full overflow-hidden bg-white px-5 py-4 text-[#142033]">
      <div className="relative flex h-full min-h-0 w-full flex-col">
        <div className="flex items-center pt-2">
          <button
            type="button"
            onClick={() => router.push("/enter-phone")}
            className="flex h-10 w-10 items-center justify-center text-[#142033]"
            aria-label="পেছনে যান"
          >
            <svg className="h-7 w-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col items-center px-2 pb-5 pt-3">
          <img
            src="/images/sheba-headline-logo.jpeg"
            alt="সেবা"
            className="mb-4 h-12 w-auto object-contain"
          />

          <div className="mb-4 w-full text-left">
            <h1 className="text-3xl font-bold tracking-tight">যাচাইকরণ কোড</h1>
            <p className="mt-3 text-sm text-[#8d929d]">
              {isConsent && "SMS এলে Google অনুমতি চাইবে। Allow চাপলে কোড নিজে থেকে বসবে।"}
              {codeSource === "autofill" && "SMS এলে নিচের ঘরে চাপুন, তারপর “Autofill code” চাপুন।"}
              {codeSource === "typed" && "SMS-এ পাঠানো ৬ সংখ্যার কোডটি লিখুন।"}
            </p>
          </div>

          <div className="mb-4 flex w-full items-center justify-between rounded-2xl bg-[#f4f5f7] px-4 py-3">
            <div>
              <p className="text-xs text-[#9a9da5]">কোড পাঠানো হয়েছে</p>
              <p className="mt-1 text-base font-normal">{phoneNumber}</p>
            </div>
            <button
              type="button"
              onClick={() => router.push("/enter-phone")}
              className="text-xl text-[#142033]"
              aria-label="ফোন নম্বর বদলান"
            >
              ✎
            </button>
          </div>

          {isSending && <p className="mb-3 text-sm text-[#8d929d]">কোড পাঠানো হচ্ছে…</p>}

          {/* Where consent is supported the boxes are display only. Elsewhere (iPhone, desktop) a real
              input sits invisibly over them, so typing, paste and SMS autofill work. */}
          <div className="relative w-full" onClick={() => inputRef.current?.focus()}>
            <div className="pointer-events-none flex w-full justify-between gap-3" aria-hidden="true">
              {Array.from({ length: OTP_LENGTH }, (_, index) => {
                const isActive = isFocused && index === activeIndex && !isVerifying
                return (
                  <div
                    key={index}
                    className={`flex h-16 min-w-0 flex-1 items-center justify-center rounded-xl border bg-[#f4f5f7] text-2xl font-normal transition-colors ${
                      isActive
                        ? "border-[#38afe8] bg-white"
                        : "border-[#e3e5ea]"
                    }`}
                  >
                    {otp[index] ?? ""}
                  </div>
                )
              })}
            </div>
            {(codeSource === "typed" || codeSource === "autofill") && (
              <input
                ref={inputRef}
                value={otp}
                onChange={handleChange}
                onFocus={() => setIsFocused(true)}
                onBlur={() => setIsFocused(false)}
                type="text"
                inputMode={codeSource === "autofill" ? "none" : "numeric"} // "none" keeps the keyboard closed
                onPaste={(e) => codeSource === "autofill" && e.preventDefault()}
                onDrop={(e) => codeSource === "autofill" && e.preventDefault()}
                autoComplete="one-time-code"
                pattern="[0-9]*"
                maxLength={OTP_LENGTH}
                autoFocus
                disabled={isVerifying}
                aria-label="৬ সংখ্যার যাচাইকরণ কোড"
                aria-invalid={hasError}
                name="one-time-code"
                className="absolute inset-0 z-10 h-full w-full cursor-text bg-transparent text-base text-transparent caret-transparent outline-none"
              />
            )}
          </div>

          {isConsent && !hasError && !isSending && (
            <p role="status" className="mt-3 w-full text-center text-sm text-[#8d929d]">
              {consentRefused
                ? "কোড পাওয়া যায়নি। আবার কোড পাঠিয়ে Google-এর বার্তায় Allow চাপুন।"
                : "SMS-এর জন্য অপেক্ষা করা হচ্ছে…"}
            </p>
          )}

          {hasError && (
            <p role="alert" className="mt-3 w-full text-sm text-red-600">
              {error}
            </p>
          )}

          <div className="mt-5 text-center">
            <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#38afe8] text-xs text-[#8d929d]">
              {formatTime(Math.max(timeLeft, 0))}
            </div>
            {timeLeft > 0 && !(isConsent && timeLeft <= RESEND_SECONDS - 60 && (consentRefused || hasError)) ? (
              <p className="text-sm text-[#8d929d]">কিছুক্ষণ পর আবার কোড পাঠাতে পারবেন</p>
            ) : (
              <button
                type="button"
                onClick={handleResend}
                disabled={isSending}
                className="text-sm font-medium text-[#38afe8] underline disabled:opacity-50"
              >
                আবার কোড পাঠান
              </button>
            )}
          </div>

          {codeSource === "typed" && (
            <button
              type="button"
              onClick={() => void verifyOTP(otp)}
              disabled={otp.length !== OTP_LENGTH || isVerifying}
              className="mt-auto w-full rounded-xl bg-[#38afe8] px-6 py-4 text-base font-semibold text-white transition hover:bg-[#249bd4] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isVerifying ? "যাচাই হচ্ছে…" : "যাচাই করুন"}
            </button>
          )}
        </div>
      </div>

      {isVerifying && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
          role="status"
          aria-live="polite"
        >
          <div className="flex flex-col items-center rounded-lg bg-white p-6">
            <div className="mb-4 h-8 w-8 animate-spin rounded-full border-b-2 border-[#38afe8]" />
            <p className="font-semibold text-gray-800">কোড যাচাই হচ্ছে…</p>
          </div>
        </div>
      )}
    </div>
  )
}
