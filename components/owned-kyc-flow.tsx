"use client"

import { useEffect, useState, useRef } from "react"
import SelfieVideoCapture from "@/components/selfie-video-capture"

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

/** "1986-08-06" -> "6 August 1986". Read as text, so a time zone can never shift the day. */
export function formatBirthDate(value: string | null): string {
  const [, year, month, day] = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "") ?? []
  const name = MONTHS[Number(month) - 1]
  return name ? `${Number(day)} ${name} ${year}` : value || "—"
}

type Details = { firstName: string | null; lastName: string | null; documentNumber: string | null; dateOfBirth: string | null; placeOfBirth: string | null; bloodGroup: string | null }
type Step = "nid" | "review" | "selfie" | "done" | "failed"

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

// Cheap checks in the browser, before any paid API call: rejects tiny, very dark or blurry photos.
// Thresholds are starting values and should be tuned with real NID photos.
const MIN_SIDE_PX = 800
const MIN_MEAN_LUMA = 45
const MIN_SHARPNESS = 3

async function checkPhotoQuality(file: File): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(file)
    if (Math.min(bitmap.width, bitmap.height) < MIN_SIDE_PX) {
      bitmap.close?.()
      return "ছবিটি খুব ছোট। আরও স্পষ্ট ছবি তুলুন।"
    }
    const size = 256
    const canvas = document.createElement("canvas")
    canvas.width = size
    canvas.height = Math.round((bitmap.height / bitmap.width) * size)
    const ctx = canvas.getContext("2d")
    if (!ctx) { bitmap.close?.(); return null }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close?.()
    const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const luma = new Float32Array(width * height)
    let sum = 0
    for (let i = 0; i < luma.length; i++) {
      const v = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]
      luma[i] = v
      sum += v
    }
    if (sum / luma.length < MIN_MEAN_LUMA) return "ছবিটি খুব অন্ধকার। ভালো আলোয় আবার তুলুন।"
    let edge = 0
    let count = 0
    for (let y = 0; y < height; y++) {
      for (let x = 1; x < width; x++) {
        edge += Math.abs(luma[y * width + x] - luma[y * width + x - 1])
        count++
      }
    }
    if (edge / count < MIN_SHARPNESS) return "ছবিটি ঝাপসা। স্থির হয়ে স্পষ্ট ছবি তুলুন।"
    return null
  } catch {
    return "ছবিটি পড়া যায়নি। অন্য ছবি দিয়ে আবার চেষ্টা করুন।"
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function readJson(res: Response): Promise<any> {
  const text = await res.text()
  try {
    return JSON.parse(text)
  } catch {
    if (res.status === 413) throw new Error("ছবিগুলো অনেক বড়। ছোট ছবি দিয়ে আবার চেষ্টা করুন।")
    if (res.status === 504 || res.status === 408) throw new Error("যাচাই বেশি সময় নিচ্ছে। ইন্টারনেট দেখে আবার চেষ্টা করুন।")
    if (res.status >= 500) throw new Error("সার্ভারে সমস্যা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।")
    throw new Error("সার্ভার থেকে উত্তর আসেনি। ইন্টারনেট দেখে আবার চেষ্টা করুন।")
  }
}

// One tappable NID card slot: shows the chosen photo, or a placeholder drawn like the card design.
function NidCardSlot({ variant, file, onPick }: { variant: "front" | "back"; file: File | null; onPick: (f: File | null) => void }) {
  const [preview, setPreview] = useState<string | null>(null)

  useEffect(() => {
    if (!file) { setPreview(null); return }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  return (
    <label className="relative block aspect-[1.8/1] w-full max-w-md cursor-pointer overflow-hidden rounded-[40px] bg-[#38b6ff]">
      <input
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          onPick(e.target.files?.[0] ?? null)
          e.target.value = ""
        }}
      />
      {preview ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview} alt={variant === "front" ? "NID সামনের ছবি" : "NID পেছনের ছবি"} className="h-full w-full object-cover" />
      ) : variant === "front" ? (
        <svg viewBox="0 0 169 193" className="absolute left-[14%] top-[16%] h-[45%] w-[22%]" aria-hidden="true">
          <circle cx="84.5" cy="42" r="42" fill="#fff" />
          <path d="M0 193 Q0 88 84.5 88 Q169 88 169 193 Z" fill="#fff" />
        </svg>
      ) : (
        <svg viewBox="0 0 180 100" className="absolute inset-0 h-full w-full" aria-hidden="true">
          <line x1="16" y1="32" x2="164" y2="32" stroke="#fff" strokeWidth="3" strokeDasharray="9 6" />
          <line x1="16" y1="52" x2="164" y2="52" stroke="#fff" strokeWidth="3" strokeDasharray="9 6" />
          <line x1="16" y1="72" x2="164" y2="72" stroke="#fff" strokeWidth="3" strokeDasharray="9 6" />
        </svg>
      )}
    </label>
  )
}

export default function OwnedKycFlow({
  phone,
  onVerified,
  onBack,
}: {
  phone: string
  onVerified: (proof: string | null) => void
  onBack?: () => void
}) {
  const [step, setStep] = useState<Step>("nid")
  const [front, setFront] = useState<File | null>(null)
  const [back, setBack] = useState<File | null>(null)
  const [details, setDetails] = useState<Details | null>(null)
  const [proof, setProof] = useState<string | null>(null)
  const [nidProof, setNidProof] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [failMessage, setFailMessage] = useState("")

  // After a successful check, go straight to the next page instead of waiting for a button.
  useEffect(() => {
    if (step !== "done") return
    const timer = setTimeout(() => onVerified(proof), 1500)
    return () => clearTimeout(timer)
  }, [step, proof, onVerified])
  const busyRef = useRef(false)
  const scanLock = useRef(false)

  const scanNid = async () => {
    if (!front || !back || scanLock.current) return
    // Lock synchronously: a double tap must not start two paid Didit sessions.
    scanLock.current = true
    setError("")
    try {
      const frontProblem = await checkPhotoQuality(front)
      if (frontProblem) { setError(`সামনের ছবি: ${frontProblem}`); return }
      const backProblem = await checkPhotoQuality(back)
      if (backProblem) { setError(`পেছনের ছবি: ${backProblem}`); return }
    } finally { if (!busyRef.current) scanLock.current = false }
    busyRef.current = true
    setBusy(true)
    try {
      const form = new FormData()
      form.append("front", await shrinkImage(front))
      form.append("back", await shrinkImage(back))
      form.append("phone", phone)
      const res = await fetch("/api/kyc/owned/nid", { method: "POST", body: form })
      const data = await readJson(res)
      if (!res.ok || !data.nidProof) throw new Error(data.error || "NID যাচাই হয়নি।")
      setNidProof(data.nidProof)
      setDetails(data.details)
      setStep("review")
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "NID স্ক্যান করা যায়নি।")
    } finally { busyRef.current = false; scanLock.current = false; setBusy(false) }
  }

  const checkSelfie = async (frames: File[]) => {
    if (!frames.length || !front || scanLock.current) return
    scanLock.current = true
    setError("")
    setFailMessage("")
    busyRef.current = true
    setBusy(true)
    try {
      const form = new FormData()
      for (let i = 0; i < frames.length; i++) form.append(`frame${i}`, await shrinkImage(frames[i]))
      form.append("reference", await shrinkImage(front))
      form.append("phone", phone)
      form.append("nidProof", nidProof ?? "")
      // Give up after 55s so the screen never stays on "যাচাই হচ্ছে…" forever.
      const res = await fetch("/api/kyc/owned/selfie", { method: "POST", body: form, signal: AbortSignal.timeout(55_000) })
      const data = await readJson(res)
      if (!res.ok) throw new Error(data.error)
      if (data.passed) {
        setProof(data.kycProof ?? null)
        setStep("done")
      } else {
        const liveOk = data.liveness?.status === "passed" || data.liveness?.status === "approved"
        const detail = data.faceMatch
          ? ` (স্ট্যাটাস: ${data.faceMatch.status || "নেই"}, স্কোর: ${data.faceMatch.score ?? "নেই"}, কী: ${data.faceMatch.keys ?? ""})`
          : ""
        setFailMessage((liveOk
          ? "সেলফির মুখ NID-এর ছবির সাথে মেলেনি। নিজের NID ও নিজের সেলফি দিয়ে আবার চেষ্টা করুন।"
          : "লাইভনেস যাচাই হয়নি। ছবির ছবি বা স্ক্রিনের ছবি নয়, নিজের মুখ সরাসরি ক্যামেরায় তুলে আবার চেষ্টা করুন।") + detail)
        setStep("failed")
      }
    } catch (e) {
      if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
        setFailMessage("যাচাইয়ে অনেক সময় লাগছে। ইন্টারনেট দেখে আবার চেষ্টা করুন।")
      } else {
        setFailMessage(e instanceof Error && e.message ? e.message : "সেলফি যাচাই করা যায়নি।")
      }
      setStep("failed")
    } finally { busyRef.current = false; scanLock.current = false; setBusy(false) }
  }

  return (
    <section className="relative flex min-h-[100dvh] w-full flex-col items-center gap-10 px-2 pb-28 pt-10">
      {onBack && step === "nid" && (
        <button onClick={onBack} aria-label="ফিরে যান" className="absolute left-2 top-4 text-3xl text-[#142033]">←</button>
      )}
      <img src="/sheba-logo.jpg" alt="সেবা" className="h-24 w-auto object-contain" />

      {step === "nid" && (
        <>
          <NidCardSlot variant="front" file={front} onPick={setFront} />
          <NidCardSlot variant="back" file={back} onPick={setBack} />
          <button
            disabled={busy}
            onClick={() => { if (!front || !back) { setError("সামনে ও পেছনের দুটি ছবিই দিন।"); return } void scanNid() }}
            className="w-[44%] min-w-[160px] rounded-full bg-[#67c6f4] py-2 text-base font-normal text-white transition active:scale-95 disabled:opacity-50"
          >
            {busy ? "স্ক্যান হচ্ছে…" : "নিশ্চিত করুন"}
          </button>
        </>
      )}

      {step === "review" && details && (
        <div className="flex w-full max-w-md flex-col gap-4">
          <div className="rounded-2xl bg-[#f4f5f7] p-4 text-sm leading-7 text-[#142033]">
            <div>নাম: <b>{[details.firstName, details.lastName].filter(Boolean).join(" ") || "—"}</b></div>
            <div>NID নম্বর: <b>{details.documentNumber || "—"}</b></div>
            <div>জন্ম তারিখ: <b>{formatBirthDate(details.dateOfBirth)}</b></div>
            <div>Blood Group: <b>{details.bloodGroup || "—"}</b></div>
            <div>Place of Birth: <b>{details.placeOfBirth || "—"}</b></div>
          </div>
          <div className="flex gap-3">
            <button onClick={() => setStep("nid")} className="flex-1 rounded-full border border-[#38b6ff] p-4 text-[#38b6ff]">আবার স্ক্যান</button>
            <button onClick={() => setStep("selfie")} className="flex-1 rounded-full bg-[#38b6ff] p-4 text-white">নিশ্চিত করুন</button>
          </div>
        </div>
      )}

      {step === "selfie" && (
        <div className="flex w-full max-w-md flex-col gap-4">
          {busy ? (
            <p className="text-center text-sm text-[#6b7280]">যাচাই হচ্ছে…</p>
          ) : (
            <SelfieVideoCapture onBack={() => setStep("review")} onDone={(frames) => void checkSelfie(frames)} />
          )}
        </div>
      )}

      {step === "failed" && (
        <div className="flex w-full max-w-md flex-col items-center gap-6 pt-6">
          <p className="text-xl font-semibold text-[#142033]">পরিচয় যাচাই হয়নি</p>
          <p className="text-center text-sm leading-7 text-red-700">{failMessage}</p>
          <div className="flex w-full gap-3">
            <button onClick={() => { setFailMessage(""); setStep("review") }} className="flex-1 rounded-full border border-[#38b6ff] p-4 text-[#38b6ff]">NID আবার দেখুন</button>
            <button onClick={() => { setFailMessage(""); setError(""); setStep("selfie") }} className="flex-1 rounded-full bg-[#38b6ff] p-4 text-white">আবার চেষ্টা করুন</button>
          </div>
        </div>
      )}

      {step === "done" && (
        <div className="flex flex-col items-center gap-4 pt-10">
          <p className="text-xl font-semibold text-[#38b6ff]">পরিচয় যাচাই সম্পন্ন</p>
          <button onClick={() => onVerified(proof)} className="rounded-full bg-[#38b6ff] px-8 py-3 text-white">চালিয়ে যান</button>
        </div>
      )}

      {error && <p role="alert" className="text-center text-sm text-red-600">{error}</p>}
    </section>
  )
}
