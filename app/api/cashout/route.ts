import { isNidVerified } from '@/lib/kyc/verified'
import { db } from '@/lib/db'
import { appUsers, transactions, notifications } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'
import { isSessionFor, normalizePhone, tokenFromRequest } from '@/lib/auth/session'
import { NextRequest, NextResponse } from 'next/server'

// Fee: ৳9 per ৳1000, paid by the sender on top of the cashout amount.
// Split of the fee: State 70%, Sheba Company 20%, Sheba Funding 10%.
const FEE_PER_1000 = 9
const STATE_SHARE = 0.7
const COMPANY_SHARE = 0.2
const COMPANY_PHONE = '01709783145'
const FUNDING_PHONE = '01930314459'

function phoneFormats(phone: string): string[] {
  return [phone, phone.replace(/^0/, '88'), phone.replace(/^88/, '0')].filter(
    (p) => p && p.length >= 10
  )
}

async function findAccount(phone: string) {
  for (const candidate of phoneFormats(phone)) {
    const found = await db.query.appUsers.findFirst({
      where: eq(appUsers.phoneNumber, candidate),
    })
    if (found) return found
  }
  return null
}

// Adds `amount` to an account (creating it if missing) and records a transaction for it.
async function creditAccount(
  phone: string,
  amount: number,
  receiptId: string,
  description: string,
  accountType: string
) {
  if (amount <= 0) return

  const existing = await findAccount(phone)
  const before = Number(existing?.balance ?? 0)
  const after = before + amount

  if (existing) {
    await db
      .update(appUsers)
      .set({ balance: BigInt(Math.floor(after)), updatedAt: new Date() })
      .where(eq(appUsers.phoneNumber, existing.phoneNumber))
  } else {
    await db.insert(appUsers).values({
      phoneNumber: phone,
      fullName: `Agent ${phone.slice(-4)}`,
      pin: '123456',
      balance: BigInt(Math.floor(after)),
      emailVerified: false,
      accountType,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
  }

  const account = await findAccount(phone)
  try {
    await db.insert(transactions).values({
      id: receiptId,
      userid: account?.id,
      phonenumber: phone,
      amount: amount,
      balanceBefore: before,
      balanceAfter: after,
      type: 'cashout',
      status: 'completed',
      description,
    } as any)
  } catch (txnError) {
    console.error('[cashout] Failed to save credit record:', txnError)
  }
}

export async function POST(request: NextRequest) {
  try {
    const { senderPhone, amount, agentPhone } = await request.json()
    const baseAmount = Number(amount)

    if (!senderPhone || !agentPhone || !Number.isFinite(baseAmount) || baseAmount <= 0) {
      return NextResponse.json(
        { success: false, error: 'Invalid request parameters' },
        { status: 400 }
      )
    }

    const trimmedSenderPhone = String(senderPhone).trim()
    const statePhone = String(agentPhone).trim()

    // Only the signed-in owner can cash out from this wallet
    if (!isSessionFor(tokenFromRequest(request), normalizePhone(trimmedSenderPhone))) {
      return NextResponse.json({ success: false, error: 'PIN দিয়ে আবার লগইন করুন' }, { status: 401 })
    }

    // Fee and split (whole taka)
    const fee = Math.round((baseAmount / 1000) * FEE_PER_1000)
    const totalDebit = baseAmount + fee
    const stateShare = Math.round(fee * STATE_SHARE)
    const companyShare = Math.round(fee * COMPANY_SHARE)
    const fundingShare = fee - stateShare - companyShare

    const sender = await db.query.appUsers.findFirst({
      where: eq(appUsers.phoneNumber, trimmedSenderPhone),
    })

    if (sender?.nidVerified !== true && !(await isNidVerified(trimmedSenderPhone))) {
      return NextResponse.json({ success: false, error: 'ক্যাশআউটের আগে NID যাচাই সম্পন্ন করুন' }, { status: 403 })
    }

    if (!sender) {
      return NextResponse.json(
        { success: false, error: 'প্রেরকের অ্যাকাউন্ট পাওয়া যায়নি' },
        { status: 404 }
      )
    }

    const senderBalance = Number(sender.balance)
    if (senderBalance < totalDebit) {
      return NextResponse.json(
        { success: false, error: 'অপর্যাপ্ত ব্যালেন্স' },
        { status: 400 }
      )
    }

    const transactionId = `CASHOUT${Date.now()}`
    const newSenderBalance = senderBalance - totalDebit

    // Debit sender: cashout amount + fee
    await db
      .update(appUsers)
      .set({
        balance: BigInt(Math.floor(newSenderBalance)),
        updatedAt: new Date(),
      })
      .where(eq(appUsers.phoneNumber, trimmedSenderPhone))

    try {
      // State agent receives the cashout amount + 70% of fee
      await creditAccount(
        statePhone,
        baseAmount + stateShare,
        `${transactionId}_rcv`,
        `Received from ${trimmedSenderPhone}`,
        'agent'
      )
      // Sheba Company 20% and Sheba Funding 10% of fee
      await creditAccount(
        COMPANY_PHONE,
        companyShare,
        `${transactionId}_company`,
        `Cashout fee (company) from ${trimmedSenderPhone}`,
        'system'
      )
      await creditAccount(
        FUNDING_PHONE,
        fundingShare,
        `${transactionId}_funding`,
        `Cashout fee (funding) from ${trimmedSenderPhone}`,
        'system'
      )
    } catch (creditError) {
      // Refund sender if crediting failed
      console.error('[cashout] Credit failed, refunding sender:', creditError)
      await db
        .update(appUsers)
        .set({ balance: BigInt(Math.floor(senderBalance)), updatedAt: new Date() })
        .where(eq(appUsers.phoneNumber, trimmedSenderPhone))
      throw creditError
    }

    // Sender transaction record
    try {
      await db.insert(transactions).values({
        id: transactionId,
        userid: sender.id,
        phonenumber: trimmedSenderPhone,
        amount: totalDebit,
        balanceBefore: senderBalance,
        balanceAfter: newSenderBalance,
        type: 'cashout',
        status: 'completed',
        description: `Cashout to ${statePhone} (amount ${baseAmount}, fee ${fee})`,
      } as any)
    } catch (txnError) {
      console.error('[cashout] Failed to save cashout record:', txnError)
    }

    try {
      await db.insert(notifications).values({
        id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        phonenumber: trimmedSenderPhone,
        message: `৳${baseAmount} ক্যাশআউট সফল হয়েছে`,
        type: 'cashout',
        isRead: false,
      } as any)
    } catch (err) {
      console.error('[cashout] Failed to save cashout notification:', err)
    }

    return NextResponse.json(
      {
        success: true,
        transaction: {
          id: transactionId,
          reference: transactionId,
          senderPhone: trimmedSenderPhone,
          amount: baseAmount,
          fee,
          totalDebit,
        },
        newSenderBalance,
      },
      { status: 200 }
    )
  } catch (error) {
    console.error('[cashout] Error in cashout API:', error)
    return NextResponse.json(
      { success: false, error: 'ক্যাশআউট প্রক্রিয়াকরণে সমস্যা হয়েছে' },
      { status: 500 }
    )
  }
}
