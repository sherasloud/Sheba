// Server-only helpers for Didit standalone APIs (Sheba-owned UI).
export const DIDIT_BASE = "https://verification.didit.me/v3"

export function diditApiKey(): string | null {
  return process.env.DIDIT_API_KEY || process.env.DIDIT_API_KEY_2 || process.env.DIDIT_API_KEY_3 || null
}

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/tiff"]

export function validImage(file: FormDataEntryValue | null): file is File {
  return file instanceof File && file.size > 0 && file.size <= MAX_IMAGE_BYTES && ALLOWED_TYPES.includes(file.type)
}

export async function diditPostForm(path: string, form: FormData): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const key = diditApiKey()
  if (!key) return { ok: false, status: 503, data: { error: "not_configured" } }
  // Bound each Didit call so the route can still answer with JSON before Vercel's hard limit.
  try {
    const response = await fetch(`${DIDIT_BASE}${path}`, {
      method: "POST",
      headers: { "x-api-key": key },
      body: form,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    })
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>
    return { ok: response.ok, status: response.status, data }
  } catch {
    return { ok: false, status: 504, data: { error: "didit_timeout" } }
  }
}
