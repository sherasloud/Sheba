import type { NextRequest } from 'next/server'
import { ADMIN_PIN_REQUIRED, adminFromRequest } from '@/lib/auth/admin'
import { appUsersCollection } from '@/lib/db/mongo-repositories'

export async function POST(request: NextRequest) {
  try {
    if (!adminFromRequest(request)) {
      return Response.json({ success: false, error: ADMIN_PIN_REQUIRED }, { status: 401 })
    }
    const { userPhone, newAccountType } = await request.json()

    const allowedAccountTypes = new Set(['personal', 'regular', 'state', 'business', 'institution', 'agent', 'admin'])
    if (typeof userPhone !== 'string' || !allowedAccountTypes.has(newAccountType)) {
      return Response.json(
        { success: false, error: 'Missing or invalid account type' },
        { status: 400 }
      )
    }

    const result = await (await appUsersCollection()).updateOne(
      { phoneNumber: userPhone },
      { $set: { accountType: newAccountType, updatedAt: new Date() } },
    )
    if (result.matchedCount !== 1) {
      return Response.json({ success: false, error: 'User not found' }, { status: 404 })
    }

    return Response.json({
      success: true,
      message: 'Account type updated successfully',
    })
  } catch (error) {
    console.error('[v0] Error updating account type:', error)
    return Response.json(
      { success: false, error: 'Failed to update account type' },
      { status: 500 }
    )
  }
}
