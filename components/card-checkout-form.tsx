"use client"

import { type FormEvent, useState } from "react"

export type CardInput = { number: string; expiry: string; cvv: string; name: string }
type Brand = "VISA" | "MASTERCARD" | "AMEX" | ""
type Errors = Partial<Record<keyof CardInput, string>>

const LOGOS: Record<Exclude<Brand, "">, string> = {
  VISA: "/images/visa-logo.png",
  MASTERCARD: "/images/mastercard-logo.png",
  AMEX: "/images/amex-logo.png",
}

const digitsOnly = (value: string) =>
  value.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/\D/g, "")

function brandOf(number: string): Brand {
  if (/^4/.test(number)) return "VISA"
  if (/^3[47]/.test(number)) return "AMEX"
  if (/^5[1-5]/.test(number)) return "MASTERCARD"
  const prefix = Number(number.slice(0, 4))
  return number.length >= 4 && prefix >= 2221 && prefix <= 2720 ? "MASTERCARD" : ""
}

function groupNumber(number: string, brand: Brand) {
  if (brand === "AMEX") return [number.slice(0, 4), number.slice(4, 10), number.slice(10)].filter(Boolean).join(" ")
  return number.match(/.{1,4}/g)?.join(" ") ?? ""
}

function passesLuhn(number: string) {
  let sum = 0
  for (let i = 0; i < number.length; i++) {
    let digit = Number(number[number.length - 1 - i])
    if (i % 2 === 1) {
      digit *= 2
      if (digit > 9) digit -= 9
    }
    sum += digit
  }
  return sum % 10 === 0
}

function validate(card: CardInput, brand: Brand): Errors {
  const errors: Errors = {}
  const lengthOk = brand === "AMEX" ? card.number.length === 15 : brand === "MASTERCARD" ? card.number.length === 16 : card.number.length >= 13
  if (!lengthOk || !passesLuhn(card.number)) errors.number = "কার্ড নম্বরটি সঠিক নয়"
  const month = Number(card.expiry.slice(0, 2))
  if (card.expiry.length !== 4 || month < 1 || month > 12) errors.expiry = "মাস ও বছর দিন"
  // A card stays valid until the end of its expiry month.
  else if (new Date(2000 + Number(card.expiry.slice(2)), month, 1) <= new Date()) errors.expiry = "মেয়াদ শেষ"
  if (card.cvv.length !== (brand === "AMEX" ? 4 : 3)) errors.cvv = brand === "AMEX" ? "৪ সংখ্যা দিন" : "৩ সংখ্যা দিন"
  if (card.name.trim().length < 2) errors.name = "কার্ডে লেখা নামটি দিন"
  return errors
}

/**
 * Sheba card form. Card details live only in this component's memory: never log them,
 * put them in localStorage/MongoDB, or send them to a Sheba API route. onSubmit must hand
 * them to a payment provider's approved direct-card API or tokenisation SDK.
 */
export default function CardCheckoutForm({
  amount,
  onSubmit,
}: {
  amount: number
  onSubmit: (card: CardInput) => Promise<{ ok: boolean; message?: string }>
}) {
  const [card, setCard] = useState<CardInput>({ number: "", expiry: "", cvv: "", name: "" })
  const [errors, setErrors] = useState<Errors>({})
  const [notice, setNotice] = useState("")
  const [busy, setBusy] = useState(false)
  const brand = brandOf(card.number)
  const taka = `৳ ${amount.toLocaleString("en-US")}`

  const update = (field: keyof CardInput, value: string) => {
    setCard((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
    setNotice("")
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    const found = validate(card, brand)
    setErrors(found)
    const first = (["number", "expiry", "cvv", "name"] as const).find((field) => found[field])
    if (first) {
      document.getElementById(`card-${first}`)?.focus()
      return
    }
    setBusy(true)
    try {
      const result = await onSubmit(card)
      setNotice(result.message ?? (result.ok ? "" : "পেমেন্ট হয়নি। আবার চেষ্টা করুন।"))
    } catch {
      setNotice("সংযোগ করা যাচ্ছে না। আবার চেষ্টা করুন।")
    } finally {
      setCard((current) => ({ ...current, cvv: "" }))
      setBusy(false)
    }
  }

  const field = (name: keyof CardInput, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <div className="min-w-0 flex-1">
      <label htmlFor={`card-${name}`} className="mb-1.5 block text-sm text-[#485163]">{label}</label>
      <div className="relative">
        <input
          id={`card-${name}`}
          disabled={busy}
          aria-invalid={Boolean(errors[name])}
          aria-describedby={errors[name] ? `card-${name}-error` : undefined}
          className={`h-14 w-full rounded-xl border bg-white px-4 text-lg text-[#142033] outline-none placeholder:text-[#8b95a5] focus:border-[#38afe8] focus:ring-2 focus:ring-[#38afe8]/25 ${errors[name] ? "border-red-500" : "border-[#cfd8e3]"}`}
          {...props}
        />
        {name === "number" && brand && (
          <img src={LOGOS[brand]} alt={brand} className="absolute right-4 top-1/2 h-7 w-11 -translate-y-1/2 bg-white object-contain" />
        )}
      </div>
      {errors[name] && <p id={`card-${name}-error`} className="mt-1 text-sm text-red-600">{errors[name]}</p>}
    </div>
  )

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto px-5 pb-6">
        <div className="mb-7 rounded-2xl bg-[#38afe8] px-5 py-5 text-white">
          <p className="text-base">সেবা অ্যাকাউন্টে যোগ হবে</p>
          <p className="mt-1 text-4xl font-semibold">{taka}</p>
        </div>

        <div className="flex flex-col gap-5">
          {field("number", "কার্ড নম্বর", {
            value: groupNumber(card.number, brand),
            onChange: (e) => {
              const digits = digitsOnly(e.target.value)
              const kind = brandOf(digits)
              update("number", digits.slice(0, kind === "AMEX" ? 15 : kind === "MASTERCARD" ? 16 : 19))
            },
            inputMode: "numeric",
            autoComplete: "cc-number",
            placeholder: "0000 0000 0000 0000",
          })}
          <div className="flex gap-4">
            {field("expiry", "মেয়াদ", {
              value: card.expiry.length > 2 ? `${card.expiry.slice(0, 2)}/${card.expiry.slice(2)}` : card.expiry,
              onChange: (e) => update("expiry", digitsOnly(e.target.value).slice(0, 4)),
              inputMode: "numeric",
              autoComplete: "cc-exp",
              placeholder: "MM/YY",
            })}
            {field("cvv", "CVV", {
              type: "password",
              value: card.cvv,
              onChange: (e) => update("cvv", digitsOnly(e.target.value).slice(0, brand === "AMEX" ? 4 : 3)),
              inputMode: "numeric",
              autoComplete: "cc-csc",
              placeholder: brand === "AMEX" ? "••••" : "•••",
            })}
          </div>
          {field("name", "কার্ডে লেখা নাম", {
            value: card.name,
            onChange: (e) => update("name", e.target.value.slice(0, 60)),
            autoComplete: "cc-name",
            autoCapitalize: "characters",
            placeholder: "যেমন: RAHIM UDDIN",
          })}
        </div>
        <p role="status" className="mt-5 text-center text-sm text-[#485163]">{notice}</p>
      </div>

      <div className="px-5 pb-[calc(20px+env(safe-area-inset-bottom))] pt-3">
        <button type="submit" disabled={busy} className="h-14 w-full rounded-full bg-[#38afe8] text-xl font-semibold text-white disabled:opacity-60">
          {busy ? "অপেক্ষা করুন..." : `${taka} যোগ করুন`}
        </button>
      </div>
    </form>
  )
}
