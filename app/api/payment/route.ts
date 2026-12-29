import { NextRequest, NextResponse } from 'next/server'
import { isNidVerified } from '@/lib/kyc/verified'
import { appUsersCollection, executeTransfer, toJsonInteger, transactionIdForRequest, TransferError } from '@/lib/db/mongo-repositories'

// Phone-to-phone payment. Uses the same atomic, server-side PIN-checked transfer as /api/send-money.
export async function POST(request: NextRequest) {
  try {
    const { senderPhone, recipientPhone, amount: rawAmount, pin } = await request.json()
    const amount = Number(rawAmount)

    if (
      typeof senderPhone !== 'string' || !senderPhone.trim() ||
      typeof recipientPhone !== 'string' || !recipientPhone.trim() ||
      typeof pin !== 'string' || !pin ||
      !Number.isSafeInteger(amount) || amount <= 0
    ) {
      return NextResponse.json(
        { success: false, error: 'Valid sender, recipient, amount, and PIN are required' },
        { status: 400 }
      )
    }

    const sender = senderPhone.trim()
    const recipient = recipientPhone.trim()
    if (sender === recipient) {
      return NextResponse.json({ success: false, error: 'নিজেকে পেমেন্ট পাঠানো যায় না' }, { status: 400 })
    }

    const senderDoc = await (await appUsersCollection()).findOne({ phoneNumber: sender })
    if (senderDoc?.nidVerified !== true && !(await isNidVerified(sender))) {
      return NextResponse.json({ success: false, error: 'লেনদেনের আগে NID যাচাই সম্পন্ন করুন' }, { status: 403 })
    }

    const transactionId = transactionIdForRequest({
      senderPhone: sender,
      receiverPhone: recipient,
      amount,
      idempotencyKey: request.headers.get('idempotency-key'),
    })

    const transfer = await executeTransfer({
      senderPhone: sender,
      receiverPhone: recipient,
      amount: BigInt(amount),
      pin,
      transactionId,
    })

    return NextResponse.json({
      success: true,
      transaction: {
        id: transactionId,
        reference: transactionId,
        senderPhone: sender,
        recipientPhone: recipient,
        amount,
      },
      newSenderBalance: toJsonInteger(transfer.senderBalance),
      newRecipientBalance: toJsonInteger(transfer.receiverBalance),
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
    console.error('[payment] Error in payment API:', error)
    return NextResponse.json({ success: false, error: 'পেমেন্ট প্রক্রিয়াকরণে সমস্যা হয়েছে' }, { status: 500 })
  }
}
