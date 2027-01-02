import 'server-only'

import { createHash, randomUUID } from 'node:crypto'
import { Long, type ClientSession, type Collection, type Filter } from 'mongodb'
import { connectToDatabase, getDatabase } from '@/lib/db/mongodb'
import { pushAfterResponse } from '@/lib/push'

export type MongoAmount = Long | number | bigint | string

export interface AppUserDocument {
  _id: string
  id: string
  phoneNumber: string
  fullName: string | null
  pin: string | null
  balance: Long | null
  accountType: string | null
  createdAt: Date
  updatedAt: Date
  diditVerified: boolean
  nidNumber: string | null
  nidVerified: boolean | null
}

export interface TransactionDocument {
  _id: string
  id: string
  userid: string
  phonenumber: string
  type: string
  amount: Long
  balanceBefore: Long
  balanceAfter: Long
  status: string | null
  description: string | null
  createdAt: Date
}

export interface NotificationDocument {
  _id: string
  id: string
  phonenumber: string
  message: string
  type: string
  isRead: boolean | null
  createdAt: Date | null
}

export async function appUsersCollection(): Promise<Collection<AppUserDocument>> {
  const db = await getDatabase()
  return db.collection<AppUserDocument>('appUsers')
}

export async function transactionsCollection(): Promise<Collection<TransactionDocument>> {
  const db = await getDatabase()
  return db.collection<TransactionDocument>('transactions')
}

export async function notificationsCollection(): Promise<Collection<NotificationDocument>> {
  const db = await getDatabase()
  return db.collection<NotificationDocument>('notifications')
}

/** Photos live outside appUsers: its schema validator rejects fields that were not in the original table. */
export interface ProfilePhotoDocument {
  _id: string // local phone, 01XXXXXXXXX
  photo: string
  updatedAt: Date
}

export async function profilePhotosCollection(): Promise<Collection<ProfilePhotoDocument>> {
  const db = await getDatabase()
  return db.collection<ProfilePhotoDocument>('profilePhotos')
}

export function toBigInt(value: MongoAmount | null | undefined): bigint {
  if (value === null || value === undefined) return BigInt(0)
  if (typeof value === 'bigint') return value
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new RangeError('Amount is not a safe integer')
    return BigInt(value)
  }
  if (typeof value === 'object' && value._bsontype === 'Long') {
    return BigInt(value.toString())
  }
  if (typeof value === 'string') return BigInt(value)
  throw new TypeError('Amount must be an integer')
}

export function toLong(value: MongoAmount): Long {
  return Long.fromString(toBigInt(value).toString())
}

export function toSafeNumber(value: MongoAmount | null | undefined): number {
  const integer = toBigInt(value)
  if (integer > BigInt(Number.MAX_SAFE_INTEGER) || integer < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new RangeError('Amount is outside the safe integer range')
  }
  return Number(integer)
}

export function toJsonInteger(value: MongoAmount | null | undefined): number | string {
  const integer = toBigInt(value)
  if (integer > BigInt(Number.MAX_SAFE_INTEGER) || integer < BigInt(Number.MIN_SAFE_INTEGER)) {
    return integer.toString()
  }
  return Number(integer)
}

export async function adjustUserBalance(
  phoneNumber: string,
  delta: MongoAmount,
  session?: ClientSession,
): Promise<boolean> {
  const users = await appUsersCollection()
  const amount = toLong(delta)
  const result = await users.updateOne(
    { phoneNumber },
    [
      {
        $set: {
          balance: { $add: [{ $ifNull: ['$balance', Long.ZERO] }, amount] },
          updatedAt: new Date(),
        },
      },
    ],
    { session },
  )
  return result.matchedCount === 1
}

export function transactionIdForRequest(input: {
  senderPhone: string
  receiverPhone: string
  amount: number
  idempotencyKey?: string | null
}): string {
  const key = input.idempotencyKey?.trim().slice(0, 200)
  if (!key) return `TXN${randomUUID().replace(/-/g, '').toUpperCase()}`
  const hash = createHash('sha256')
    .update(`${key}:${input.senderPhone}:${input.receiverPhone}:${input.amount}`)
    .digest('hex')
    .slice(0, 40)
    .toUpperCase()
  return `TXN${hash}`
}

export class TransferError extends Error {
  constructor(public readonly code: 'USER_NOT_FOUND' | 'PIN_INVALID' | 'INSUFFICIENT_BALANCE' | 'WRITE_CONFLICT') {
    super(code)
    this.name = 'TransferError'
  }
}

export interface TransferOutcome {
  transactionId: string
  amount: bigint
  senderBalance: bigint
  receiverBalance: bigint
  senderName: string | null
  receiverName: string | null
}

export async function executeTransfer(input: {
  senderPhone: string
  receiverPhone: string
  amount: MongoAmount
  pin?: string
  transactionId: string
}): Promise<TransferOutcome> {
  const amount = toBigInt(input.amount)
  if (amount <= BigInt(0)) throw new RangeError('Transfer amount must be positive')

  const { client, db } = await connectToDatabase()
  const session = client.startSession()
  // Set only when this call moves money, so a repeated request does not notify twice.
  let notice: { phone: string; message: string } | null = null
  try {
    const outcome = await session.withTransaction(async () => {
      notice = null
      const users = db.collection<AppUserDocument>('appUsers')
      const transactions = db.collection<TransactionDocument>('transactions')
      const notifications = db.collection<NotificationDocument>('notifications')
      const sender = await users.findOne({ phoneNumber: input.senderPhone }, { session })
      const receiver = await users.findOne({ phoneNumber: input.receiverPhone }, { session })

      if (!sender || !receiver) throw new TransferError('USER_NOT_FOUND')
      if (input.pin !== undefined && sender.pin !== input.pin) throw new TransferError('PIN_INVALID')

      const priorTransaction = await transactions.findOne({ _id: input.transactionId }, { session })
      if (priorTransaction) {
        return {
          transactionId: input.transactionId,
          amount: toBigInt(priorTransaction.amount),
          senderBalance: toBigInt(sender.balance),
          receiverBalance: toBigInt(receiver.balance),
          senderName: sender.fullName,
          receiverName: receiver.fullName,
        }
      }

      const senderBalance = toBigInt(sender.balance)
      const receiverBalance = toBigInt(receiver.balance)
      if (senderBalance < amount) throw new TransferError('INSUFFICIENT_BALANCE')

      const senderBalanceAfter = senderBalance - amount
      const receiverBalanceAfter = receiverBalance + amount
      const now = new Date()
      const senderFilter: Filter<AppUserDocument> = sender.balance === undefined
        ? { _id: sender._id, balance: { $exists: false } }
        : { _id: sender._id, balance: sender.balance }
      const receiverFilter: Filter<AppUserDocument> = receiver.balance === undefined
        ? { _id: receiver._id, balance: { $exists: false } }
        : { _id: receiver._id, balance: receiver.balance }

      const senderUpdate = await users.updateOne(
        senderFilter,
        { $set: { balance: toLong(senderBalanceAfter), updatedAt: now } },
        { session },
      )
      const receiverUpdate = await users.updateOne(
        receiverFilter,
        { $set: { balance: toLong(receiverBalanceAfter), updatedAt: now } },
        { session },
      )
      if (senderUpdate.matchedCount !== 1 || receiverUpdate.matchedCount !== 1) {
        throw new TransferError('WRITE_CONFLICT')
      }

      const transactionId = input.transactionId
      const receivedTransactionId = `${transactionId}_rcv`
      await transactions.insertMany([
        {
          _id: transactionId,
          id: transactionId,
          userid: sender.id,
          phonenumber: sender.phoneNumber,
          type: 'transfer',
          amount: toLong(amount),
          balanceBefore: toLong(senderBalance),
          balanceAfter: toLong(senderBalanceAfter),
          status: 'completed',
          description: `Transfer to ${receiver.phoneNumber}`,
          createdAt: now,
        },
        {
          _id: receivedTransactionId,
          id: receivedTransactionId,
          userid: receiver.id,
          phonenumber: receiver.phoneNumber,
          type: 'transfer',
          amount: toLong(amount),
          balanceBefore: toLong(receiverBalance),
          balanceAfter: toLong(receiverBalanceAfter),
          status: 'completed',
          description: `Received from ${sender.phoneNumber}`,
          createdAt: now,
        },
      ], { session })

      const notificationId = `notif_${randomUUID()}`
      const message = `${sender.fullName || 'User'} আপনাকে ৳${amount.toString()} পাঠিয়েছে`
      await notifications.insertOne({
        _id: notificationId,
        id: notificationId,
        phonenumber: receiver.phoneNumber,
        message,
        type: 'transfer',
        isRead: false,
        createdAt: now,
      }, { session })
      notice = { phone: receiver.phoneNumber, message }

      return {
        transactionId,
        amount,
        senderBalance: senderBalanceAfter,
        receiverBalance: receiverBalanceAfter,
        senderName: sender.fullName,
        receiverName: receiver.fullName,
      }
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } })

    if (!outcome) throw new Error('Transfer transaction returned no result')
    const sent = notice as { phone: string; message: string } | null
    if (sent) pushAfterResponse(sent.phone, sent.message)
    return outcome
  } finally {
    await session.endSession()
  }
}

/**
 * Adds a verified incoming payment to a wallet exactly once. transactionId must be stable for
 * the payment: the balance change and the record keyed by it commit together or not at all.
 */
export async function creditWalletOnce(input: {
  transactionId: string
  phone: string
  amount: MongoAmount
  type: string
  description: string
}): Promise<'credited' | 'already_credited' | 'user_not_found'> {
  const amount = toBigInt(input.amount)
  if (amount <= BigInt(0)) throw new RangeError('Credit amount must be positive')

  const digits = input.phone.replace(/\D/g, '')
  const local = digits.startsWith('880') ? digits.slice(2) : digits
  const message = `আপনার অ্যাকাউন্টে ৳${amount.toString()} যোগ হয়েছে`
  const { client, db } = await connectToDatabase()
  const session = client.startSession()
  try {
    const outcome = await session.withTransaction(async () => {
      const users = db.collection<AppUserDocument>('appUsers')
      const transactions = db.collection<TransactionDocument>('transactions')
      if (await transactions.findOne({ _id: input.transactionId }, { session })) return 'already_credited' as const

      let user = null
      for (const phoneNumber of [local, `88${local}`, `+88${local}`]) {
        user = await users.findOne({ phoneNumber }, { session })
        if (user) break
      }
      if (!user) return 'user_not_found' as const

      const before = toBigInt(user.balance)
      const after = before + amount
      const now = new Date()
      // A concurrent write to this account or the same _id aborts and retries the transaction.
      await users.updateOne({ _id: user._id }, { $set: { balance: toLong(after), updatedAt: now } }, { session })
      await transactions.insertOne({
        _id: input.transactionId,
        id: input.transactionId,
        userid: user.id,
        phonenumber: user.phoneNumber,
        type: input.type,
        amount: toLong(amount),
        balanceBefore: toLong(before),
        balanceAfter: toLong(after),
        status: 'completed',
        description: input.description,
        createdAt: now,
      }, { session })
      const notificationId = `notif_${randomUUID()}`
      await db.collection<NotificationDocument>('notifications').insertOne({
        _id: notificationId,
        id: notificationId,
        phonenumber: user.phoneNumber,
        message,
        type: input.type,
        isRead: false,
        createdAt: now,
      }, { session })
      return 'credited' as const
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } })

    if (!outcome) throw new Error('Wallet credit returned no result')
    if (outcome === 'credited') pushAfterResponse(local, message)
    return outcome
  } finally {
    await session.endSession()
  }
}
