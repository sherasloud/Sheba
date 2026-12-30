import { appUsersCollection } from "@/lib/db/mongo-repositories"

// Stored numbers may be saved as 01…, 8801… or +8801…; check every form.
export function phoneForms(phone: string): string[] {
  const original = phone.trim()
  const digits = original.replace(/\D/g, "")
  const local = digits.startsWith("880") ? `0${digits.slice(3)}` : digits
  const withCountry = local.startsWith("0") ? `880${local.slice(1)}` : local
  return [...new Set([original, local, withCountry, `+${withCountry}`])].filter((p) => p.length >= 10)
}

// NID-verified status lives on the Mongo account record.
export async function isNidVerified(phone: string): Promise<boolean> {
  const user = await (await appUsersCollection()).findOne({ phoneNumber: { $in: phoneForms(phone) } })
  return user?.nidVerified === true
}
