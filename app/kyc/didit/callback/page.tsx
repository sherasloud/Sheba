"use client"

import { useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"

export default function DiditCallbackPage() {
  const router = useRouter()
  const searchParams = useSearchParams()

  useEffect(() => {
    const status = (searchParams.get("status") || "").toLowerCase()
    const sessionId = searchParams.get("verificationSessionId") || ""
    const approved = status === "approved" || status === "completed" || status === "success"
    if (approved) {
      sessionStorage.setItem("diditKycApproved", "true")
      sessionStorage.setItem("diditSessionId", sessionId)
      localStorage.setItem("isVerified", "true")
    } else {
      sessionStorage.removeItem("diditKycApproved")
      localStorage.setItem("isVerified", "false")
    }
    if (window.parent !== window) {
      window.parent.postMessage({ type: "didit-kyc-result", status: approved ? "approved" : status || "pending", sessionId }, window.location.origin)
      return
    }
    router.replace(approved ? "/?verified=success" : `/onboarding?kyc=${status || "pending"}`)
  }, [router, searchParams])

  return <main className="flex min-h-[100dvh] items-center justify-center bg-white text-[#38afe8]">যাচাইকরণ ফলাফল গ্রহণ করা হচ্ছে...</main>
}
