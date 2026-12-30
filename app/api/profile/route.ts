import { type NextRequest, NextResponse } from 'next/server'
import { type AppUserDocument, appUsersCollection } from '@/lib/db/mongo-repositories'
import { isSessionFor, normalizePhone, tokenFromRequest } from '@/lib/auth/session'

// Profile photos are stored as small JPEG/PNG/WebP data URLs (the client shrinks them to 256px).
const MAX_PIC_LENGTH = 200_000
const PIC_PATTERN = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/

/** Updates the signed-in user's own name and/or profile photo. */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const phone = typeof body?.phone === 'string' ? normalizePhone(body.phone) : ''
    if (!phone) {
      return NextResponse.json({ success: false, error: 'Phone number required' }, { status: 400 })
    }
    if (!isSessionFor(tokenFromRequest(request), phone)) {
      return NextResponse.json({ success: false, error: 'PIN verification required' }, { status: 401 })
    }

    const update: Partial<AppUserDocument> = {}

    if (body.fullName !== undefined) {
      const name = typeof body.fullName === 'string' ? body.fullName.trim().replace(/\s+/g, ' ') : ''
      if (name.length < 2 || name.length > 60) {
        return NextResponse.json({ success: false, error: 'নাম ২ থেকে ৬০ অক্ষরের মধ্যে হতে হবে' }, { status: 400 })
      }
      update.fullName = name
    }

    if (body.profilePic !== undefined) {
      if (body.profilePic === null) {
        update.profilePic = null
      } else if (
        typeof body.profilePic === 'string' &&
        body.profilePic.length <= MAX_PIC_LENGTH &&
        PIC_PATTERN.test(body.profilePic)
      ) {
        update.profilePic = body.profilePic
      } else {
        return NextResponse.json({ success: false, error: 'ছবিটি খুব বড় বা সঠিক ফরম্যাটে নেই' }, { status: 400 })
      }
    }

    if (Object.keys(update).length === 0) {
      return NextResponse.json({ success: false, error: 'Nothing to update' }, { status: 400 })
    }

    const users = await appUsersCollection()
    const result = await users.updateOne(
      { phoneNumber: { $in: [phone, `88${phone}`, `+88${phone}`] } },
      { $set: update },
    )
    if (result.matchedCount === 0) {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
    }

    return NextResponse.json({
      success: true,
      fullName: update.fullName ?? undefined,
      profilePic: update.profilePic ?? undefined,
    })
  } catch (error) {
    console.error('[v0] Error updating profile:', error)
    return NextResponse.json({ success: false, error: 'Database connection error' }, { status: 500 })
  }
}
