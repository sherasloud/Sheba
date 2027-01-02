import { NextRequest, NextResponse } from 'next/server'
import { toJsonInteger, transactionsCollection } from '@/lib/db/mongo-repositories'
import { ownerOnly } from '@/lib/auth/guards'

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const phoneNumber = searchParams.get('phone')

    if (!phoneNumber) {
      return NextResponse.json(
        { success: false, message: 'Phone number required' },
        { status: 400 }
      )
    }

    const denied = ownerOnly(request, phoneNumber)
    if (denied) return denied

    const collection = await transactionsCollection()
    const userTransactions = await collection
      .find({ phonenumber: phoneNumber })
      .sort({ createdAt: -1 })
      .toArray()

    const formattedTransactions = userTransactions.map((txn) => ({
      id: txn.id,
      type: txn.type,
      amount: toJsonInteger(txn.amount),
      otherPhone: txn.description?.match(/(?:Transfer to|Received from)\s+([+\d]+)/i)?.[1] ?? null,
      status: txn.status,
      description: txn.description,
      date: txn.createdAt?.toISOString().split('T')[0],
      time: txn.createdAt?.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
      }),
      createdAt: txn.createdAt?.toISOString(),
    }))

    return NextResponse.json({
      success: true,
      transactions: formattedTransactions,
      total: formattedTransactions.length,
    })
  } catch (error: any) {
    console.error('[v0] Transaction history error:', error)
    return NextResponse.json(
      { success: false, message: 'Failed to fetch history: ' + error.message },
      { status: 500 }
    )
  }
}
