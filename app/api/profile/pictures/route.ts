import { type NextRequest, NextResponse } from 'next/server'
import { appUsersCollection, transactionsCollection } from '@/lib/db/mongo-repositories'
import { isSessionFor, normalizePhone, tokenFromRequest } from '@/lib/auth/session'

const PHONE_PATTERN = /^01\d{9}$/

/**
 * Returns profile photos for counterparties the signed-in user has transacted with.
 * Anyone else's number gets nothing, so photos cannot be looked up by phone number alone.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const me = typeof body?.phone === 'string' ? normalizePhone(body.phone) : ''
    if (!me) {
      return NextResponse.json({ success: false, error: 'Phone number required' }, { status: 400 })
    }
    if (!isSessionFor(tokenFromRequest(request), me)) {
      return NextResponse.json({ success: false, error: 'PIN verification required' }, { status: 401 })
    }

    const wanted = Array.isArray(body.phones)
      ? [...new Set(body.phones.map((p: unknown) => normalizePhone(String(p))))]
          .filter((p) => PHONE_PATTERN.test(p) && p !== me)
          .slice(0, 50)
      : []
    if (wanted.length === 0) {
      return NextResponse.json({ success: true, pictures: {} })
    }

    const myVariants = [me, `88${me}`, `+88${me}`]
    const transactions = await transactionsCollection()
    const related = await transactions
      .find(
        {
          phonenumber: { $in: myVariants },
          $or: wanted.map((p) => ({ description: { $regex: p } })),
        },
        { projection: { description: 1 } },
      )
      .toArray()

    const allowed = wanted.filter((p) => related.some((tx) => tx.description?.includes(p)))
    if (allowed.length === 0) {
      return NextResponse.json({ success: true, pictures: {} })
    }

    const users = await appUsersCollection()
    const people = await users
      .find(
        { phoneNumber: { $in: allowed.flatMap((p) => [p, `88${p}`, `+88${p}`]) } },
        { projection: { phoneNumber: 1, profilePic: 1 } },
      )
      .toArray()

    const pictures: Record<string, string> = {}
    for (const person of people) {
      const key = normalizePhone(person.phoneNumber)
      if (person.profilePic) pictures[key] = person.profilePic
    }

    return NextResponse.json({ success: true, pictures })
  } catch (error) {
    console.error('[v0] Error loading profile pictures:', error)
    return NextResponse.json({ success: false, error: 'Database connection error' }, { status: 500 })
  }
}
