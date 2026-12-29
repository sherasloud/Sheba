"use client"

import { useState } from "react"


// Phone photos are often 4-10 MB; the hosting platform rejects large request bodies with a
// plain-text error, which then fails JSON parsing. Shrink to a sensible size before upload.
async function shrinkImage(file: File): Promise<File> {
  const MAX_SIDE = 1600
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const ctx = canvas.getContext("2d")
    if (!ctx) return file
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close?.()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85))
    if (!blob) return file
    return new File([blob], "photo.jpg", { type: "image/jpeg" })
  } catch {
    return file
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function readJson(res: Response): Promise<any> {
  const text = await res.text()
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(res.status === 413 ? "ছবিগুলো অনেক বড়। ছোট ছবি দিয়ে আবার চেষ্টা করুন।" : "সার্ভার থেকে উত্তর আসেনি। ইন্টারনেট দেখে আবার চেষ্টা করুন।")
  }
}

type Details = { firstName: string | null; lastName: string | null; documentNumber: string | null; dateOfBirth: string | null }
type Step = "nid-front" | "nid-back" | "review" | "selfie" | "done"

// Sheba-owned identity check: NID front/back scan, then selfie (liveness + face match).
// Calls onVerified with a server-signed proof for new accounts, or null when the account already exists.
export default function OwnedKycFlow({
  phone,
  onVerified,
  onBack,
}: {
  phone: string
  onVerified: (proof: string | null) => void
  onBack?: () => void
}) {
  const [step, setStep] = useState<Step>("nid-front")
  const [front, setFront] = useState<File | null>(null)
  const [back, setBack] = useState<File | null>(null)
  const [selfie, setSelfie] = useState<File | null>(null)
  const [details, setDetails] = useState<Details | null>(null)
  const [proof, setProof] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const scanNid = async () => {
    if (!front || !back) return
    setBusy(true); setError("")
    const form = new FormData()
    try {
      form.append("front", await shrinkImage(front))
      form.append("back", await shrinkImage(back))
      const res = await fetch("/api/kyc/owned/nid", { method: "POST", body: form })
      const data = await readJson(res)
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
    try {
      form.append("selfie", await shrinkImage(selfie))
      form.append("reference", await shrinkImage(front))
      form.append("phone", phone)
      const res = await fetch("/api/kyc/owned/selfie", { method: "POST", body: form })
      const data = await readJson(res)
      if (!res.ok) throw new Error(data.error)
      if (data.passed) {
        setProof(data.kycProof ?? null)
        setStep("done")
      } else {
        setError("সেলফি মেলেনি। ভালো আলোয় সরাসরি তাকিয়ে আবার তুলুন।")
      }
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "সেলফি যাচাই করা যায়নি।")
    } finally { setBusy(false) }
  }

  return (
    <section className="flex flex-col gap-5">
      <h1 className="text-center text-2xl font-bold text-[#38afe8]">পরিচয় যাচাই</h1>

      {step === "nid-front" && (
        <div className="flex flex-col gap-4">
          <label className="text-sm">NID কার্ডের সামনের ছবি<input className="mt-2 block w-full" type="file" accept="image/*" capture="environment" onChange={(e) => setFront(e.target.files?.[0] ?? null)} /></label>
          <div className="flex gap-3">
            {onBack && <button onClick={onBack} className="flex-1 rounded-full border border-[#38afe8] p-4 text-[#38afe8]">ফিরে যান</button>}
            <button disabled={!front} onClick={() => setStep("nid-back")} className="flex-1 rounded-full bg-[#38afe8] p-4 text-white disabled:opacity-50">পরবর্তী</button>
          </div>
        </div>
      )}

      {step === "nid-back" && (
        <div className="flex flex-col gap-4">
          <label className="text-sm">NID কার্ডের পেছনের ছবি (Back Face)<input className="mt-2 block w-full" type="file" accept="image/*" capture="environment" onChange={(e) => setBack(e.target.files?.[0] ?? null)} /></label>
          <div className="flex gap-3">
            <button onClick={() => setStep("nid-front")} className="flex-1 rounded-full border border-[#38afe8] p-4 text-[#38afe8]">ফিরে যান</button>
            <button disabled={!back || busy} onClick={scanNid} className="flex-1 rounded-full bg-[#38afe8] p-4 text-white disabled:opacity-50">{busy ? "স্ক্যান হচ্ছে…" : "স্ক্যান করুন"}</button>
          </div>
        </div>
      )}

      {step === "review" && details && (
        <div className="flex flex-col gap-4">
          <div className="rounded-2xl bg-[#f4f5f7] p-4 text-sm leading-7">
            <div>নাম: <b>{[details.firstName, details.lastName].filter(Boolean).join(" ") || "—"}</b></div>
            <div>NID নম্বর: <b>{details.documentNumber || "—"}</b></div>
            <div>জন্ম তারিখ: <b>{details.dateOfBirth || "—"}</b></div>
          </div>
          <div className="flex gap-3">
            <button onClick={() => setStep("nid-front")} className="flex-1 rounded-full border border-[#38afe8] p-4 text-[#38afe8]">আবার স্ক্যান</button>
            <button onClick={() => setStep("selfie")} className="flex-1 rounded-full bg-[#38afe8] p-4 text-white">নিশ্চিত করুন</button>
          </div>
        </div>
      )}

      {step === "selfie" && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-[#6b7280]">আপনার সেলফি তুলুন। ভালো আলোয়, সরাসরি ক্যামেরার দিকে তাকিয়ে থাকুন।</p>
          <input type="file" accept="image/*" capture="user" onChange={(e) => setSelfie(e.target.files?.[0] ?? null)} />
          <div className="flex gap-3">
            <button onClick={() => setStep("review")} className="flex-1 rounded-full border border-[#38afe8] p-4 text-[#38afe8]">ফিরে যান</button>
            <button disabled={!selfie || busy} onClick={checkSelfie} className="flex-1 rounded-full bg-[#38afe8] p-4 text-white disabled:opacity-50">{busy ? "যাচাই হচ্ছে…" : "যাচাই করুন"}</button>
          </div>
        </div>
      )}

      {step === "done" && (
        <div className="flex flex-col items-center gap-4 pt-10">
          <p className="text-xl font-semibold text-[#38afe8]">পরিচয় যাচাই সম্পন্ন</p>
          <button onClick={() => onVerified(proof)} className="rounded-full bg-[#38afe8] px-8 py-3 text-white">চালিয়ে যান</button>
        </div>
      )}

      {error && <p role="alert" className="text-center text-sm text-red-600">{error}</p>}
    </section>
  )
}
