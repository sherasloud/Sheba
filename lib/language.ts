"use client"

import { useSyncExternalStore } from "react"

type Language = "en" | "bn"

const KEY = "shebaLanguage"
const CHANGED = "shebaLanguageChanged"

/** null until the user picks one; the app then looks the way it always did. */
export function savedLanguage(): Language | null {
  const value = localStorage.getItem(KEY)
  return value === "en" || value === "bn" ? value : null
}

export function saveLanguage(language: Language) {
  localStorage.setItem(KEY, language)
  window.dispatchEvent(new Event(CHANGED))
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange)
  window.addEventListener("storage", onChange)
  return () => {
    window.removeEventListener(CHANGED, onChange)
    window.removeEventListener("storage", onChange)
  }
}

export function useLanguage() {
  const chosen = useSyncExternalStore(subscribe, savedLanguage, () => null)
  return {
    language: chosen ?? "en",
    /** Text that is English until Bangla is picked. */
    t: (en: string, bn: string) => (chosen === "bn" ? bn : en),
    /** Text that is Bangla until English is picked. */
    tb: (en: string, bn: string) => (chosen === "en" ? en : bn),
  }
}
