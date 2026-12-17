"use client"

import { useEffect } from "react"

export function OrientationLock() {
  useEffect(() => {
    try {
      const orientation = typeof screen !== "undefined" ? screen.orientation : undefined
      if (!orientation || typeof orientation.lock !== "function") return

      // Some browsers throw immediately instead of rejecting; either way must never crash the app.
      Promise.resolve(orientation.lock("portrait-primary")).catch(() => {})
    } catch {
      // Orientation lock is optional and only works in some standalone/fullscreen contexts.
    }
  }, [])

  return null
}
