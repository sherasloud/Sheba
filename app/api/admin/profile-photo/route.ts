import { type NextRequest, NextResponse } from 'next/server'
import { adminOnly } from '@/lib/auth/guards'
import { normalizePhone } from '@/lib/auth/session'
import { profilePhotosCollection } from '@/lib/db/mongo-repositories'

/** One user's profile photo as an image. The list adds ?v=, so a new photo is never hidden by the cache. */
export async function GET(request: NextRequest) {
  const denied = adminOnly(request)
  if (denied) return denied

  try {
    const phone = normalizePhone(request.nextUrl.searchParams.get('phone') ?? '')
    const saved = await (await profilePhotosCollection()).findOne({ _id: phone })
    const [, type, data] = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(saved?.photo ?? '') ?? []
    if (!data) return new NextResponse(null, { status: 404 })

    return new NextResponse(new Uint8Array(Buffer.from(data, 'base64')), {
      headers: {
        'Content-Type': type,
        'Cache-Control': 'private, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    console.error('[v0] Profile photo failed:', error)
    return new NextResponse(null, { status: 500 })
  }
}
