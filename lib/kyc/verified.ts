import { inArray } from "drizzle-orm"
import { db } from "@/lib/db"
import { appUsers } from "@/lib/db/schema"
import { appUsersCollection } from "@/lib/db/mongo-repositories"

// Stored numbers may be saved as 01…, 8801… or +8801…; check every form.
export function phoneForms(phone: string): string[] {
  const original = phone.trim()
  const digits = original.replace(/\D/g, "")
  const local = digits.startsWith("880") ? `0${digits.slice(3)}` : digits
  const withCountry = local.startsWith("0") ? `880${local.slice(1)}` : local
  return [...new Set([original, local, withCountry, `+${withCountry}`])].filter((p) => p.length >= 10)
}

// A user counts as NID-verified if either store records it. Verification is written to both.
export async function isNidVerified(phone: string): Promise<boolean> {
  const forms = phoneForms(phone)
  const mongoUser = await (await appUsersCollection()).findOne({ phoneNumber: { $in: forms } })
  if (mongoUser?.nidVerified === true) return true
  const neonUser = await db.query.appUsers.findFirst({
    where: inArray(appUsers.phoneNumber, forms),
    columns: { nidVerified: true },
  })
  return neonUser?.nidVerified === true
}
