import { randomUUID } from 'node:crypto'
import { Long } from 'mongodb'
import { NextRequest, NextResponse } from 'next/server'
import { isAdminPhone } from '@/lib/account-manager'
import { appUsersCollection } from '@/lib/db/mongo-repositories'

export async function POST(request: NextRequest) {
  try {
    const { adminPhone, phone, name, accountType } = await request.json()
    if (typeof adminPhone !== 'string' || !isAdminPhone(adminPhone)) {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 })
    }

    const normalizedPhone = typeof phone === 'string' ? phone.replace(/\D/g, '') : ''
    const normalizedName = typeof name === 'string' ? name.trim() : ''
    const normalizedAccountType = typeof accountType === 'string' ? accountType.trim().toLowerCase() : ''
    const allowedTypes = new Set(['personal', 'regular', 'state', 'business', 'institution'])
    if (!/^01\d{9}$/.test(normalizedPhone) || !normalizedName || normalizedName.length > 120 || !allowedTypes.has(normalizedAccountType)) {
      return NextResponse.json({ error: 'Invalid account details' }, { status: 400 })
    }

    const users = await appUsersCollection()
    const existingUser = await users.findOne({ phoneNumber: normalizedPhone })
    if (existingUser) {
      await users.updateOne(
        { _id: existingUser._id },
        { $set: { accountType: normalizedAccountType, fullName: normalizedName, updatedAt: new Date() } },
      )
      return NextResponse.json({
        success: true,
        message: 'Account updated',
        user: { phone: normalizedPhone, name: normalizedName, accountType: normalizedAccountType },
      })
    }

    const id = `user_${randomUUID()}`
    await users.insertOne({
      _id: id,
      id,
      phoneNumber: normalizedPhone,
      fullName: normalizedName,
      pin: '123456',
      balance: Long.ZERO,
      accountType: normalizedAccountType,
      createdAt: new Date(),
      updatedAt: new Date(),
      diditVerified: false,
      nidNumber: null,
      nidVerified: false,
    })

    return NextResponse.json({
      success: true,
      message: 'Account created successfully',
      user: { phone: normalizedPhone, name: normalizedName, accountType: normalizedAccountType, balance: 0 },
    }, { status: 201 })
  } catch (error) {
    console.error('[v0] Error adding account:', error)
    return NextResponse.json({ error: 'Failed to add account' }, { status: 500 })
  }
}
