"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"

type Details = { firstName: string | null; lastName: string | null; documentNumber: string | null; dateOfBirth: string | null }

export default function OwnedKycPage() {
  const router = useRouter()
  const [step, setStep] = useState<"nid-front" | "nid-back" | "review" | "selfie" | "done">("nid-front")
  const [front, setFront] = useState<File | null>(null)
  const [back, setBack] = useState<File | null>(null)
  const [selfie, setSelfie] = useState<File | null>(null)
  const [details, setDetails] = useState<Details | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const scanNid = async () => {
    if (!front || !back) return
    setBusy(true); setError("")
    const form = new FormData()
    form.append("front", front)
    form.append("back", back)
    try {
      const res = await fetch("/api/kyc/owned/nid", { method: "POST", body: form })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setDetails(data.details)
      setStep("review")
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "NID স্ক্যান করা যায়নি।")
    } finally { setBusy(false) }
  }

  const checkSelfie = async () => {
    if (!selfie || !front) return
    setBusy(true); setError("")
    const form = new FormData()
    form.append("selfie", selfie)
    form.append("reference", front)
    form.append("phone", localStorage.getItem("phoneNumber") ?? "")
    try {
      const res = await fetch("/api/kyc/owned/selfie", { method: "POST", body: form })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      if (data.passed) setStep("done")
      else setError("সেলফি মেলেনি। ভালো আলোয় সরাসরি তাকিয়ে আবার তুলুন।")
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "সেলফি যাচাই করা যায়নি।")
    } finally { setBusy(false) }
  }

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col gap-5 bg-white p-6 text-[#142033]">
      <h1 className="text-center text-2xl font-bold text-[#38afe8]">পরিচয় যাচাই</h1>

      {step === "nid-front" && (
        <section className="flex flex-col gap-4">
          <label className="text-sm">NID কার্ডের সামনের ছবি<input className="mt-2 block w-full" type="file" accept="image/*" capture="environment" onChange={(e) => setFront(e.target.files?.[0] ?? null)} /></label>
          <div className="flex gap-3">
            <button onClick={() => router.back()} className="flex-1 rounded-full border border-[#38afe8] p-4 text-[#38afe8]">ফিরে যান</button>
            <button disabled={!front} onClick={() => setStep("nid-back")} className="flex-1 rounded-full bg-[#38afe8] p-4 text-white disabled:opacity-50">পরবর্তী</button>
          </div>
        </section>
      )}

      {step === "nid-back" && (
        <section className="flex flex-col gap-4">
          <label className="text-sm">NID কার্ডের পেছনের ছবি (Back Face)<input className="mt-2 block w-full" type="file" accept="image/*" capture="environment" onChange={(e) => setBack(e.target.files?.[0] ?? null)} /></label>
          <div className="flex gap-3">
            <button onClick={() => setStep("nid-front")} className="flex-1 rounded-full border border-[#38afe8] p-4 text-[#38afe8]">ফিরে যান</button>
            <button disabled={!back || busy} onClick={scanNid} className="flex-1 rounded-full bg-[#38afe8] p-4 text-white disabled:opacity-50">{busy ? "স্ক্যান হচ্ছে…" : "স্ক্যান করুন"}</button>
          </div>
        </section>
      )}

      {step === "review" && details && (
        <section className="flex flex-col gap-4">
          <div className="rounded-2xl bg-[#f4f5f7] p-4 text-sm leading-7">
            <div>নাম: <b>{[details.firstName, details.lastName].filter(Boolean).join(" ") || "—"}</b></div>
            <div>NID নম্বর: <b>{details.documentNumber || "—"}</b></div>
            <div>জন্ম তারিখ: <b>{details.dateOfBirth || "—"}</b></div>
          </div>
          <div className="flex gap-3">
            <button onClick={() => setStep("nid-front")} className="flex-1 rounded-full border border-[#38afe8] p-4 text-[#38afe8]">আবার স্ক্যান</button>
            <button onClick={() => setStep("selfie")} className="flex-1 rounded-full bg-[#38afe8] p-4 text-white">নিশ্চিত করুন</button>
          </div>
        </section>
      )}

      {step === "selfie" && (
        <section className="flex flex-col gap-4">
          <p className="text-sm text-[#6b7280]">আপনার সেলফি তুলুন। ভালো আলোয়, সরাসরি ক্যামেরার দিকে তাকিয়ে থাকুন।</p>
          <input type="file" accept="image/*" capture="user" onChange={(e) => setSelfie(e.target.files?.[0] ?? null)} />
          <div className="flex gap-3">
            <button onClick={() => setStep("review")} className="flex-1 rounded-full border border-[#38afe8] p-4 text-[#38afe8]">ফিরে যান</button>
            <button disabled={!selfie || busy} onClick={checkSelfie} className="flex-1 rounded-full bg-[#38afe8] p-4 text-white disabled:opacity-50">{busy ? "যাচাই হচ্ছে…" : "যাচাই করুন"}</button>
          </div>
        </section>
      )}

      {step === "done" && (
        <section className="flex flex-col items-center gap-4 pt-10">
          <p className="text-xl font-semibold text-[#38afe8]">পরিচয় যাচাই সম্পন্ন</p>
          <button onClick={() => router.replace("/")} className="rounded-full bg-[#38afe8] px-8 py-3 text-white">হোমে যান</button>
        </section>
      )}

      {error && <p role="alert" className="text-center text-sm text-red-600">{error}</p>}
    </main>
  )
}
