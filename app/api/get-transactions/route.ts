import { NextRequest, NextResponse } from 'next/server'
import { toJsonInteger, transactionsCollection } from '@/lib/db/mongo-repositories'
import { ownerOnly } from '@/lib/auth/guards'

export async function POST(request: NextRequest) {
  try {
    const { phone } = await request.json()

    if (!phone) {
      return NextResponse.json(
        { success: false, message: 'Phone required' },
        { status: 400 }
      )
    }

    const denied = ownerOnly(request, phone)
    if (denied) return denied

    const trimmedPhone = String(phone).trim()
    const collection = await transactionsCollection()
    const sorted = await collection.find({ phonenumber: trimmedPhone, status: { $ne: 'failed' } }).sort({ createdAt: -1 }).toArray()

    return NextResponse.json({
      success: true,
      transactions: sorted.map((tx) => ({
        id: tx.id,
        userid: tx.userid,
        phonenumber: tx.phonenumber,
        amount: toJsonInteger(tx.amount),
        type: tx.type,
        status: tx.status,
        description: tx.description,
        balanceBefore: toJsonInteger(tx.balanceBefore),
        balanceAfter: toJsonInteger(tx.balanceAfter),
        createdAt: tx.createdAt,
      })),
      count: sorted.length,
    })
  } catch (error) {
    console.error('[v0] Error fetching transactions:', error)
    return NextResponse.json(
      { success: false, message: 'Failed to fetch transactions' },
      { status: 500 }
    )
  }
}
