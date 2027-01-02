"use client"

import { useEffect, useState } from "react"
import { saveLanguage, useLanguage } from "@/lib/language"
import { disablePush, enablePush, readPushState, type PushState } from "@/lib/push-client"

const ROW = "flex w-full items-center justify-between text-left"

export function LanguageRow() {
  const { language, t } = useLanguage()
  return (
    <button type="button" onClick={() => saveLanguage(language === "en" ? "bn" : "en")} className={ROW}>
      <span>{t("Language", "ভাষা")}</span>
      <span className="whitespace-nowrap text-right">{language === "bn" ? "বাংলা" : "English"}</span>
    </button>
  )
}

export function NotificationRow() {
  const { t, tb } = useLanguage()
  const [state, setState] = useState<PushState | "busy">("busy")
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let stopped = false
    readPushState()
      .catch((): PushState => "off")
      .then((next) => {
        if (!stopped) setState(next)
      })
    return () => {
      stopped = true
    }
  }, [])

  const toggle = async () => {
    if (state !== "on" && state !== "off") return
    setFailed(false)
    setState("busy")
    try {
      setState(await (state === "on" ? disablePush() : enablePush()))
    } catch (error) {
      console.error("[v0] Notification switch failed:", error)
      setState(state)
      setFailed(true)
    }
  }

  const note = failed
    ? tb("Could not change it. Try again.", "চালু করা যায়নি। আবার চেষ্টা করুন।")
    : state === "blocked"
      ? tb("Notifications are blocked. Allow them for Sheba in your phone's settings.", "ফোনের সেটিংসে সেবার নোটিফিকেশন বন্ধ করা আছে। সেখান থেকে চালু করুন।")
      : state === "install"
        ? tb("On iPhone, add Sheba to the Home Screen from Safari and open it from there.", "iPhone-এ Safari থেকে সেবাকে Home Screen-এ যোগ করে সেখান থেকে খুলুন।")
        : state === "unsupported"
          ? tb("This app or browser cannot show phone notifications.", "এই অ্যাপ বা ব্রাউজারে ফোন নোটিফিকেশন চলে না।")
          : ""

  return (
    <div>
      <button type="button" onClick={toggle} disabled={state === "busy"} aria-pressed={state === "on"} className={ROW}>
        <span>{t("Notification", "নোটিফিকেশন")}</span>
        <span className={`text-right ${state === "on" ? "text-[#1FBFFF]" : ""}`}>
          {state === "busy" ? "…" : state === "on" ? t("On", "চালু") : state === "off" ? t("Turn on", "চালু করুন") : t("Off", "বন্ধ")}
        </span>
      </button>
      {note && <p role="status" className="mt-2 text-sm text-gray-500">{note}</p>}
    </div>
  )
}

export function ChangePinRow() {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={ROW}>
        <span>{t("PIN", "পিন")}</span>
        <span className="text-right">{t("Change PIN", "পিন বদলান")}</span>
      </button>
      {open && <ChangePinDialog onClose={() => setOpen(false)} />}
    </>
  )
}

function ChangePinDialog({ onClose }: { onClose: () => void }) {
  const { tb } = useLanguage()
  const [currentPin, setCurrentPin] = useState("")
  const [newPin, setNewPin] = useState("")
  const [repeatPin, setRepeatPin] = useState("")
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)

  const messages: Record<string, string> = {
    login: tb("Log in again with your PIN", "PIN দিয়ে আবার লগইন করুন"),
    format: tb("The new PIN must be 6 digits", "নতুন পিন ৬ সংখ্যার হতে হবে"),
    same: tb("The new PIN must be different from the current one", "নতুন পিন আগেরটা থেকে আলাদা হতে হবে"),
    weak: tb("This PIN is too easy to guess. Choose another.", "এই পিন সহজে অনুমান করা যায়। অন্য পিন দিন।"),
    wrong: tb("Current PIN is wrong", "বর্তমান পিন ভুল"),
    repeat: tb("The two new PINs do not match", "নতুন পিন দুটো মেলেনি"),
    server: tb("Could not change the PIN. Try again.", "পিন বদলানো যায়নি। আবার চেষ্টা করুন।"),
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (newPin !== repeatPin) return setError("repeat")
    setSaving(true)
    setError("")
    try {
      const response = await fetch("/api/change-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPin, newPin }),
      })
      const result = await response.json()
      if (result.success) setDone(true)
      else setError(result.reason in messages ? result.reason : "server")
    } catch {
      setError("server")
    } finally {
      setSaving(false)
    }
  }

  const field = (label: string, value: string, setValue: (pin: string) => void, autoComplete: string) => (
    <label className="mb-3 block text-sm text-gray-700">
      {label}
      <input
        type="password"
        inputMode="numeric"
        autoComplete={autoComplete}
        maxLength={6}
        value={value}
        onChange={(event) => setValue(event.target.value.replace(/\D/g, ""))}
        className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-3 text-lg tracking-[0.4em] text-gray-900"
      />
    </label>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 text-base">
      <div role="dialog" aria-modal="true" aria-labelledby="change-pin-title" className="w-full max-w-sm rounded-lg bg-white p-6">
        <h2 id="change-pin-title" className="mb-4 text-lg font-bold text-gray-900">{tb("Change PIN", "পিন বদলান")}</h2>
        {done ? (
          <>
            <p role="status" className="mb-4 text-gray-900">{tb("Your PIN has been changed. Use the new PIN from now on.", "পিন বদলানো হয়েছে। এখন থেকে নতুন পিন ব্যবহার করুন।")}</p>
            <button type="button" onClick={onClose} className="w-full rounded-lg bg-[#29a9eb] py-3 font-semibold text-white">{tb("OK", "ঠিক আছে")}</button>
          </>
        ) : (
          <form onSubmit={submit}>
            {field(tb("Current PIN", "বর্তমান পিন"), currentPin, setCurrentPin, "current-password")}
            {field(tb("New PIN (6 digits)", "নতুন পিন (৬ সংখ্যা)"), newPin, setNewPin, "new-password")}
            {field(tb("New PIN again", "নতুন পিন আবার দিন"), repeatPin, setRepeatPin, "new-password")}
            {error && <p role="alert" className="mb-3 text-sm text-red-600">{messages[error]}</p>}
            <div className="flex gap-3">
              <button type="button" onClick={onClose} className="flex-1 rounded-lg bg-gray-200 py-3 font-semibold text-gray-700">{tb("Cancel", "বাতিল")}</button>
              <button
                type="submit"
                disabled={saving || !currentPin || newPin.length !== 6 || repeatPin.length !== 6}
                className="flex-1 rounded-lg bg-[#29a9eb] py-3 font-semibold text-white disabled:opacity-50"
              >
                {saving ? "…" : tb("Save", "সংরক্ষণ")}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
