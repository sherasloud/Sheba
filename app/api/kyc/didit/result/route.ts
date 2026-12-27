import { NextRequest, NextResponse } from "next/server"

export const runtime = "nodejs"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Returns only the fields the app shows after a Didit scan. Never logs personal data.
export async function GET(request: NextRequest) {
  const sessionId = request.nextUrl.searchParams.get("sessionId") || ""
  if (!UUID_RE.test(sessionId)) {
    return NextResponse.json({ error: "Invalid session." }, { status: 400 })
  }

  const apiKey = process.env.DIDIT_API_KEY || process.env.DIDIT_API_KEY_2 || process.env.DIDIT_API_KEY_3
  if (!apiKey) {
    return NextResponse.json({ error: "Identity verification is not configured." }, { status: 503 })
  }

  const response = await fetch(`https://verification.didit.me/v3/session/${sessionId}/decision/`, {
    headers: { "x-api-key": apiKey },
    cache: "no-store",
  })
  const data = await response.json().catch(() => ({})) as Record<string, unknown>
  if (!response.ok) {
    return NextResponse.json({ error: "Unable to load verification result." }, { status: 502 })
  }

  const id = Array.isArray(data.id_verifications) ? (data.id_verifications[0] as Record<string, unknown> | undefined) : undefined

  return NextResponse.json({
    status: String(data.status || "").toLowerCase(),
    details: id
      ? {
          firstName: id.first_name ?? null,
          lastName: id.last_name ?? null,
          documentNumber: id.document_number ?? null,
          dateOfBirth: id.date_of_birth ?? null,
          expirationDate: id.expiration_date ?? null,
          nationality: id.nationality ?? null,
          documentType: id.document_type ?? null,
        }
      : null,
  })
}
