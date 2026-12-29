"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import OwnedKycFlow from "@/components/owned-kyc-flow"

export default function OwnedKycPage() {
  const router = useRouter()
  const [phone, setPhone] = useState<string | null>(null)

  useEffect(() => {
    setPhone(localStorage.getItem("phoneNumber") ?? "")
  }, [])

  if (phone === null) return null
  if (!phone) {
    return <main className="p-6 text-center">আগে লগইন করুন।</main>
  }

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col gap-5 bg-white p-6 text-[#142033]">
      <OwnedKycFlow phone={phone} onVerified={() => router.replace("/")} onBack={() => router.back()} />
    </main>
  )
}
