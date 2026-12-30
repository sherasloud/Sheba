// One-time copy of EVERY Neon table into Mongo, so nothing is lost when Neon is removed.
//
// Safety rules:
//   - Nothing is deleted or overwritten. A row is inserted only if Mongo does not already have it.
//   - appUsers is matched by phone number (Mongo may already hold the account under another _id).
//   - Balances already in Mongo are never changed. Neon-only balances are printed for review.
//   - Dry run by default. Nothing is written until --apply is given.
//   - Prints row counts from Neon and Mongo for every table at the end so they can be compared.
//
// Run:    npx tsx scripts/copy-neon-to-mongo.ts           (dry run)
//         npx tsx scripts/copy-neon-to-mongo.ts --apply   (write)
// Needs:  DATABASE_URL (Neon) and MONGODB_URI (Mongo).
import { Pool } from "pg"
import { MongoClient, Long } from "mongodb"

const apply = process.argv.includes("--apply")

// Table -> Mongo collection, the key that identifies a row, and which columns are bigint / timestamp.
const TABLES: { table: string; key: string; bigints: string[]; dates: string[] }[] = [
  { table: "appUsers", key: "phoneNumber", bigints: ["balance"], dates: ["createdAt", "updatedAt"] },
  { table: "otps", key: "id", bigints: [], dates: ["expiresAt", "createdAt"] },
  { table: "transactions", key: "id", bigints: ["amount", "balanceBefore", "balanceAfter"], dates: ["createdAt"] },
  { table: "notifications", key: "id", bigints: [], dates: ["createdAt"] },
  { table: "institutions", key: "id", bigints: [], dates: ["createdAt"] },
  { table: "classes", key: "id", bigints: ["classLevel"], dates: ["createdAt"] },
  { table: "students", key: "id", bigints: [], dates: ["createdAt"] },
  { table: "feeStructures", key: "id", bigints: ["feeAmount"], dates: ["createdAt"] },
  { table: "feePayments", key: "id", bigints: ["amount"], dates: ["dueDate", "paidDate", "createdAt"] },
  { table: "serviceProviders", key: "id", bigints: ["balance"], dates: ["verificationCodeExpiry", "verifiedAt", "createdAt"] },
  { table: "servicePayments", key: "id", bigints: ["amount"], dates: ["createdAt"] },
  { table: "user", key: "id", bigints: [], dates: ["createdAt", "updatedAt"] },
  { table: "session", key: "id", bigints: [], dates: ["createdAt", "updatedAt"] },
  { table: "account", key: "id", bigints: [], dates: ["createdAt", "updatedAt"] },
  { table: "verification", key: "id", bigints: [], dates: ["createdAt", "updatedAt"] },
]

const toMongoValue = (value: unknown, isBigint: boolean, isDate: boolean) => {
  if (value === null || value === undefined) return null
  if (isBigint) return Long.fromString(String(value))
  if (isDate) return value instanceof Date ? value : new Date(String(value))
  return value
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set")
  const mongoUri = process.env.MONGODB_URI ?? process.env.MONGODB_CONNECTION_STRING ?? process.env.MONGODB_URL
  if (!mongoUri) throw new Error("MONGODB_URI is not set")

  const neon = new Pool({ connectionString: process.env.DATABASE_URL })
  const mongo = new MongoClient(mongoUri)
  await mongo.connect()
  const db = mongo.db()
  const report: string[] = []

  for (const spec of TABLES) {
    const exists = await neon.query(
      `select exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = $1) as ok`,
      [spec.table]
    )
    if (!exists.rows[0]?.ok) {
      report.push(`${spec.table}: not in Neon, skipped`)
      continue
    }

    const { rows } = await neon.query(`select * from "${spec.table}"`)
    const collection = db.collection(spec.table)
    let inserted = 0
    let already = 0
    const balanceNotes: string[] = []

    for (const row of rows) {
      const doc: Record<string, unknown> = {}
      for (const [column, value] of Object.entries(row)) {
        doc[column] = toMongoValue(value, spec.bigints.includes(column), spec.dates.includes(column))
      }
      const keyValue = row[spec.key]
      if (keyValue === null || keyValue === undefined || keyValue === "") continue

      // Keys for appUsers may be stored in several phone formats.
      const filter =
        spec.table === "appUsers" && typeof keyValue === "string"
          ? { phoneNumber: { $in: [keyValue, `88${keyValue.replace(/^0/, "")}`, `+88${keyValue.replace(/^0/, "")}`] } }
          : { [spec.key]: keyValue }

      const found = await collection.findOne(filter)
      if (found) {
        already++
        // Verification written only to Neon must reach Mongo, because the app now reads Mongo only.
        if (spec.table === "appUsers") {
          const set: Record<string, unknown> = {}
          if (row.nidVerified === true && found.nidVerified !== true) set.nidVerified = true
          if (row.nidNumber && !found.nidNumber) set.nidNumber = row.nidNumber
          if (Object.keys(set).length) {
            report.push(`   verification copied: ${keyValue} ${JSON.stringify(set)}`)
            if (apply) await collection.updateOne({ _id: found._id }, { $set: set })
          }
        }
        if (spec.table === "appUsers" && String(found.balance ?? 0) !== String(row.balance ?? 0)) {
          balanceNotes.push(`${keyValue}: Neon ${row.balance} / Mongo ${String(found.balance ?? 0)}`)
        }
        continue
      }
      inserted++
      if (apply) {
        await collection.insertOne({ _id: row.id ?? keyValue, ...doc } as never)
      }
    }

    const neonCount = rows.length
    const mongoCount = await collection.countDocuments()
    report.push(
      `${spec.table}: Neon ${neonCount}, Mongo before ${apply ? "(see after)" : mongoCount}, ${apply ? "inserted" : "would insert"} ${inserted}, already in Mongo ${already}`
    )
    balanceNotes.forEach((line) => report.push(`   balance differs (Mongo kept): ${line}`))
  }

  console.log(apply ? "APPLIED\n" : "DRY RUN (nothing written)\n")
  console.log(report.join("\n"))
  if (apply) {
    console.log("\nCounts after copy:")
    for (const spec of TABLES) {
      const count = await db.collection(spec.table).countDocuments()
      console.log(`  ${spec.table}: Mongo ${count}`)
    }
  }
  await mongo.close()
  await neon.end()
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
