// One-time copy of account rows from Neon (appUsers) into Mongo (appUsers).
// Mongo is the account store after this change, so this only adds what Mongo lacks.
// Balances are NOT copied: Mongo balances are the source of truth. Differences are printed for review.
//
// Dry run (default):  npx tsx scripts/copy-neon-users-to-mongo.ts
// Apply the changes:  npx tsx scripts/copy-neon-users-to-mongo.ts --apply
//
// Needs DATABASE_URL (Neon) and MONGODB_URI (Mongo) in the environment.
import { Pool } from "pg"
import { MongoClient, Long } from "mongodb"
import { randomUUID } from "node:crypto"

const apply = process.argv.includes("--apply")

async function main() {
  const neon = new Pool({ connectionString: process.env.DATABASE_URL })
  const mongoUri = process.env.MONGODB_URI ?? process.env.MONGODB_CONNECTION_STRING ?? process.env.MONGODB_URL
  if (!mongoUri) throw new Error("MONGODB_URI is not set")
  const mongo = new MongoClient(mongoUri)
  await mongo.connect()
  const users = mongo.db().collection("appUsers")

  const { rows } = await neon.query(
    `select "id", "phoneNumber", "fullName", "pin", "balance", "accountType", "nidVerified", "nidNumber", "createdAt", "updatedAt" from "appUsers"`
  )
  let added = 0
  let updated = 0
  const balanceDiffs: string[] = []

  for (const row of rows) {
    const phone = String(row.phoneNumber ?? "").trim()
    if (!phone) continue
    const existing = await users.findOne({ phoneNumber: { $in: [phone, `88${phone.replace(/^0/, "")}`, `+88${phone.replace(/^0/, "")}`] } })
    if (!existing) {
      added++
      if (apply) {
        await users.insertOne({
          _id: randomUUID(),
          id: row.id ?? randomUUID(),
          phoneNumber: phone,
          fullName: row.fullName ?? null,
          pin: row.pin ?? null,
          balance: Long.fromString(String(row.balance ?? 0)),
          accountType: row.accountType ?? null,
          createdAt: row.createdAt ?? new Date(),
          updatedAt: row.updatedAt ?? new Date(),
          diditVerified: false,
          nidVerified: row.nidVerified === true,
          nidNumber: row.nidNumber ?? null,
        })
      }
      continue
    }
    const set: Record<string, unknown> = {}
    if (row.nidVerified === true && existing.nidVerified !== true) set.nidVerified = true
    if (row.nidNumber && !existing.nidNumber) set.nidNumber = row.nidNumber
    if (Object.keys(set).length) {
      updated++
      if (apply) await users.updateOne({ _id: existing._id }, { $set: { ...set, updatedAt: new Date() } })
    }
    const neonBalance = String(row.balance ?? 0)
    const mongoBalance = String(existing.balance ?? 0)
    if (neonBalance !== mongoBalance) balanceDiffs.push(`${phone}: Neon ${neonBalance} / Mongo ${mongoBalance}`)
  }

  console.log(`${apply ? "APPLIED" : "DRY RUN"}: Neon rows ${rows.length}, to add ${added}, to update ${updated}`)
  if (balanceDiffs.length) {
    console.log("Balance differences (Mongo kept as source of truth; review these):")
    balanceDiffs.forEach((line) => console.log("  " + line))
  }
  await mongo.close()
  await neon.end()
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
