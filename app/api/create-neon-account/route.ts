import { randomUUID } from 'node:crypto'
import { Long } from 'mongodb'
import { NextRequest, NextResponse } from 'next/server'
import { appUsersCollection, toJsonInteger } from '@/lib/db/mongo-repositories'
import { verifyKycProof } from '@/lib/kyc/proof'

export async function POST(request: NextRequest) {
  try {
    const { phone, name, pin, accountType = 'personal', nidNumber, kycProof } = await request.json()
    const normalizedPhone = typeof phone === 'string' ? phone.trim() : ''
    const normalizedName = typeof name === 'string' ? name.trim() : ''
    const normalizedPin = String(pin ?? '')
    const normalizedNidNumber = nidNumber ? String(nidNumber).replace(/\D/g, '') || null : null

    if (!normalizedPhone || !normalizedName || !normalizedPin) {
      return NextResponse.json({ error: 'Phone, name, and PIN required' }, { status: 400 })
    }

    // Accounts are created only after a passed NID + selfie check (server-signed proof).
    if (!verifyKycProof(kycProof, normalizedPhone)) {
      return NextResponse.json({ success: false, error: 'NID যাচাই ছাড়া অ্যাকাউন্ট খোলা যাবে না' }, { status: 403 })
    }

    const users = await appUsersCollection()
    const existingUser = await users.findOne({ phoneNumber: normalizedPhone })
    if (existingUser) {
      if (existingUser.accountType === accountType) {
        return NextResponse.json({
          success: false,
          error: 'Account already exists with this type',
          user: {
            phoneNumber: existingUser.phoneNumber,
            fullName: existingUser.fullName,
            balance: toJsonInteger(existingUser.balance),
            accountType: existingUser.accountType,
          },
        }, { status: 400 })
      }

      await users.updateOne(
        { _id: existingUser._id },
        { $set: { accountType, fullName: normalizedName, updatedAt: new Date() } },
      )
      return NextResponse.json({
        success: true,
        message: `Account type converted from ${existingUser.accountType} to ${accountType}`,
        user: {
          phoneNumber: existingUser.phoneNumber,
          fullName: normalizedName,
          balance: toJsonInteger(existingUser.balance),
          accountType,
          account_type: accountType,
        },
      })
    }

    const id = `user_${randomUUID()}`
    await users.insertOne({
      _id: id,
      id,
      phoneNumber: normalizedPhone,
      nidNumber: normalizedNidNumber,
      nidVerified: true,
      fullName: normalizedName,
      pin: normalizedPin,
      balance: Long.ZERO,
      accountType: String(accountType),
      createdAt: new Date(),
      updatedAt: new Date(),
      diditVerified: false,
    })

    const verifyUser = await users.findOne({ _id: id })
    if (!verifyUser) throw new Error('User insertion verification failed')

    return NextResponse.json({
      success: true,
      message: 'Account created successfully',
      user: {
        phoneNumber: verifyUser.phoneNumber,
        fullName: verifyUser.fullName,
        balance: toJsonInteger(verifyUser.balance),
        accountType: verifyUser.accountType,
        account_type: verifyUser.accountType,
      },
    }, { status: 201 })
  } catch (error) {
    console.error('[v0] Error creating account:', error)
    return NextResponse.json({ error: 'Failed to create account' }, { status: 500 })
  }
}
