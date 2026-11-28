import { type NextRequest, NextResponse } from 'next/server'
import {
  appUsersCollection,
  executeTransfer,
  toJsonInteger,
  transactionIdForRequest,
  TransferError,
} from '@/lib/db/mongo-repositories'

export async function GET(request: NextRequest) {
  const phoneNumber = new URL(request.url).searchParams.get('phoneNumber')?.trim()
  if (!phoneNumber) {
    return NextResponse.json({ success: false, message: 'Phone number required' }, { status: 400 })
  }

  try {
    const user = await (await appUsersCollection()).findOne({ phoneNumber })
    if (!user) return NextResponse.json({ success: false, message: 'User not found' }, { status: 404 })

    return NextResponse.json({
      success: true,
      user: {
        phoneNumber: user.phoneNumber,
        fullName: user.fullName,
        isVerified: user.diditVerified,
        accountNumber: user.id,
      },
      balance: toJsonInteger(user.balance),
    })
  } catch (error) {
    console.error('[v0] Transfer account lookup failed:', error)
    return NextResponse.json({ success: false, message: 'Database error' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const { senderPhone, receiverPhone, amount: rawAmount, pin, reference } = await request.json()
    const amount = Number(rawAmount)
    if (
      typeof senderPhone !== 'string' || !senderPhone.trim() ||
      typeof receiverPhone !== 'string' || !receiverPhone.trim() ||
      typeof pin !== 'string' || !pin ||
      !Number.isSafeInteger(amount) || amount <= 0
    ) {
      return NextResponse.json({ success: false, message: 'Valid sender, receiver, amount, and PIN are required' }, { status: 400 })
    }

    const sender = senderPhone.trim()
    const receiver = receiverPhone.trim()
    if (sender === receiver) {
      return NextResponse.json({ success: false, message: 'Cannot transfer to yourself' }, { status: 400 })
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
    const senderBalance = toJsonInteger(transfer.senderBalance)
    const receiverBalance = toJsonInteger(transfer.receiverBalance)
    const timestamp = new Date().toISOString()

    return NextResponse.json({
      success: true,
      message: 'Money transferred successfully',
      transactionId,
      transaction: {
        id: transactionId,
        amount,
        fee: 0,
        receiverName: transfer.receiverName,
        receiverPhone: receiver,
        senderNewBalance: senderBalance,
        receiverNewBalance: receiverBalance,
        timestamp,
        reference: typeof reference === 'string' ? reference.slice(0, 120) : `Transfer to ${receiver}`,
      },
      newSenderBalance: senderBalance,
      newReceiverBalance: receiverBalance,
      localStorage: {
        updateSenderBalance: { phone: sender, newBalance: senderBalance },
        updateReceiverBalance: { phone: receiver, newBalance: receiverBalance },
        addSenderTransaction: {
          id: `SEND_${transactionId}_${sender.slice(-4)}`,
          type: 'Send Money',
          amount: -amount,
          date: timestamp.slice(0, 10),
          time: new Date(timestamp).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          status: 'completed',
          to: receiver,
          recipient: receiver,
          recipientName: transfer.receiverName,
          transactionId,
          description: `Sent Tk${amount.toLocaleString()} to ${transfer.receiverName || 'User'} (${receiver})`,
        },
        addReceiverTransaction: {
          id: `RECV_${transactionId}_${receiver.slice(-4)}`,
          type: 'Receive Money',
          amount,
          date: timestamp.slice(0, 10),
          time: new Date(timestamp).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          status: 'completed',
          from: sender,
          sender,
          senderName: transfer.senderName,
          transactionId,
          description: `Received Tk${amount.toLocaleString()} from ${transfer.senderName || 'User'} (${sender})`,
        },
      },
    })
  } catch (error) {
    if (error instanceof TransferError) {
      const status = error.code === 'USER_NOT_FOUND' ? 404 : error.code === 'PIN_INVALID' ? 401 : error.code === 'INSUFFICIENT_BALANCE' ? 400 : 409
      const message = error.code === 'USER_NOT_FOUND'
        ? 'Sender or receiver account not found'
        : error.code === 'PIN_INVALID'
          ? 'Invalid PIN'
          : error.code === 'INSUFFICIENT_BALANCE'
            ? 'Insufficient balance'
            : 'Transfer conflict; please retry'
      return NextResponse.json({ success: false, message }, { status })
    }
    console.error('[v0] Transfer failed:', error)
    return NextResponse.json({ success: false, message: 'Transfer failed' }, { status: 500 })
  }
}
