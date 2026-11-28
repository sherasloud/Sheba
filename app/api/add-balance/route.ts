import { NextRequest, NextResponse } from 'next/server'
import { isAdminPhone } from '@/lib/account-manager'
import { adjustUserBalance, appUsersCollection, toBigInt, toJsonInteger } from '@/lib/db/mongo-repositories'

export async function POST(request: NextRequest) {
  try {
    const { adminPhone, phone, amount: rawAmount } = await request.json()
    if (typeof adminPhone !== 'string' || !isAdminPhone(adminPhone)) {
      return NextResponse.json({ success: false, error: 'Admin access required' }, { status: 403 })
    }

    const amount = Number(rawAmount)
    if (typeof phone !== 'string' || !phone.trim() || !Number.isSafeInteger(amount) || amount <= 0) {
      return NextResponse.json({ success: false, error: 'Phone and positive amount required' }, { status: 400 })
    }

    const originalPhone = phone.trim()
    const phonesToTry = [...new Set([
      originalPhone,
      originalPhone.replace(/^0/, '88'),
      originalPhone.replace(/^88/, '0'),
    ].filter((candidate) => candidate.length >= 10))]
    const users = await appUsersCollection()
    const user = await users.findOne({ phoneNumber: { $in: phonesToTry } })
    if (!user) {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
    }

    const updated = await adjustUserBalance(user.phoneNumber, BigInt(amount))
    if (!updated) {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
    }

    const updatedUser = await users.findOne({ _id: user._id })
    if (!updatedUser) throw new Error('Updated account was not found')
    const balanceAfter = toBigInt(updatedUser.balance)

    return NextResponse.json({
      success: true,
      message: `Added ৳${amount} to ${user.fullName || 'User'}`,
      user: {
        phone: user.phoneNumber,
        name: user.fullName,
        balanceBefore: toJsonInteger(balanceAfter - BigInt(amount)),
        balanceAfter: toJsonInteger(balanceAfter),
      },
    })
  } catch (error) {
    console.error('[v0] ADD-BALANCE: Error:', error)
    return NextResponse.json({ success: false, error: 'Failed to add balance' }, { status: 500 })
  }
}
