import { NextRequest, NextResponse } from 'next/server'
import { sendTransactionSMS } from '@/lib/services/sms'
import { isNidVerified } from '@/lib/kyc/verified'
import { appUsersCollection, executeTransfer, toJsonInteger, transactionIdForRequest, TransferError } from '@/lib/db/mongo-repositories'
import { getDatabase } from '@/lib/db/mongodb'

export async function POST(request: NextRequest) {
  try {
    const { senderPhone, receiverPhone, amount: rawAmount, pin } = await request.json()
    const amount = Number(rawAmount)
    if (
      typeof senderPhone !== 'string' || !senderPhone.trim() ||
      typeof receiverPhone !== 'string' || !receiverPhone.trim() ||
      typeof pin !== 'string' || !pin ||
      !Number.isSafeInteger(amount) || amount <= 0
    ) {
      return NextResponse.json({ success: false, error: 'Valid sender, receiver, amount, and PIN are required' }, { status: 400 })
    }

    const sender = senderPhone.trim()
    const receiver = receiverPhone.trim()
    if (sender === receiver) {
      return NextResponse.json({ success: false, error: 'নিজেকে টাকা পাঠানো যায় না' }, { status: 400 })
    }

    const senderDoc = await (await appUsersCollection()).findOne({ phoneNumber: sender })
    if (senderDoc?.nidVerified !== true && !(await isNidVerified(sender))) {
      return NextResponse.json({ success: false, error: 'লেনদেনের আগে NID যাচাই সম্পন্ন করুন' }, { status: 403 })
    }

    const transactionId = transactionIdForRequest({
      senderPhone: sender,
      receiverPhone: receiver,
      amount,
      idempotencyKey: request.headers.get('idempotency-key'),
    })
    const transfer = await executeTransfer({
      senderPhone: sender,
      receiverPhone: receiver,
      amount: BigInt(amount),
      pin,
      transactionId,
    })
    // State accounts: record Sheba's commission (৳5 per ৳1000) in a ledger. The sender's balance is not charged.
    // Keyed by transactionId, so a retry does not record it twice.
    if (senderDoc?.accountType === 'state') {
      const commission = Math.ceil(amount / 1000) * 5
      const db = await getDatabase()
      await db.collection('commissions').updateOne(
        { _id: transactionId as never },
        { $setOnInsert: { _id: transactionId, senderPhone: sender, receiverPhone: receiver, amount, commission, transactionId, createdAt: new Date() } },
        { upsert: true }
      )
    }

    const newSenderBalance = toJsonInteger(transfer.senderBalance)
    const newReceiverBalance = toJsonInteger(transfer.receiverBalance)

    void Promise.allSettled([
      sendTransactionSMS({
        phoneNumber: sender,
        direction: 'sent',
        amount,
        balance: Number(newSenderBalance),
        transactionId,
        peerPhone: receiver,
      }),
      sendTransactionSMS({
        phoneNumber: receiver,
        direction: 'received',
        amount,
        balance: Number(newReceiverBalance),
        transactionId: `${transactionId}_rcv`,
        peerPhone: sender,
      }),
    ])

    return NextResponse.json({
      success: true,
      transaction: {
        id: transactionId,
        reference: transactionId,
        senderPhone: sender,
        receiverPhone: receiver,
        amount,
      },
      newSenderBalance,
      newReceiverBalance,
    })
  } catch (error) {
    if (error instanceof TransferError) {
      const status = error.code === 'USER_NOT_FOUND' ? 404 : error.code === 'PIN_INVALID' ? 401 : error.code === 'INSUFFICIENT_BALANCE' ? 400 : 409
      const message = error.code === 'USER_NOT_FOUND'
        ? 'প্রেরক বা প্রাপকের অ্যাকাউন্ট পাওয়া যায়নি'
        : error.code === 'PIN_INVALID'
          ? 'ভুল পিন। আবার চেষ্টা করুন।'
          : error.code === 'INSUFFICIENT_BALANCE'
            ? 'অপর্যাপ্ত ব্যালেন্স'
            : 'লেনদেনে দ্বন্দ্ব হয়েছে, আবার চেষ্টা করুন'
      return NextResponse.json({ success: false, error: message }, { status })
    }
    console.error('[v0] Error in send-money API:', error)
    return NextResponse.json({ success: false, error: 'লেনদেন প্রক্রিয়াকরণে সমস্যা হয়েছে' }, { status: 500 })
  }
}
