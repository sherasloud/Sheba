"use client"

import { useEffect } from "react"

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error("[sheba] page error:", error)
  }, [error])

  return (
    <main className="flex min-h-[100dvh] w-full flex-col items-center justify-center bg-white px-6 text-center text-[#142033]">
      <h1 className="text-2xl font-semibold">কিছু একটা সমস্যা হয়েছে</h1>
      <p className="mt-3 max-w-sm text-base text-[#6b7280]">পেজটি দেখানো যায়নি। আবার চেষ্টা করুন।</p>
      <p className="mt-4 max-w-sm break-words text-xs text-[#9a9da5]">{error.message}</p>
      <button
        type="button"
        onClick={() => reset()}
        className="mt-6 rounded-xl bg-[#38afe8] px-6 py-3 font-semibold text-white"
      >
        আবার চেষ্টা করুন
      </button>
    </main>
  )
}
