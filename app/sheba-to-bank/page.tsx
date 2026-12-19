"use client"

import Link from "next/link"
import Image from "next/image"
import { ArrowLeft } from "lucide-react"
import { bangladeshBanks } from "@/lib/bangladesh-banks"

export default function BankTransferPage() {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="sticky top-0 z-10 flex items-center justify-between bg-white px-4 py-4 text-[#38afe8] border-b border-[#edf0f3]">
        <Link href="/" aria-label="ফিরে যান" className="flex">
          <ArrowLeft className="h-6 w-6" />
        </Link>
        <h1 className="flex-1 text-center text-lg font-medium">Bank Transfer</h1>
        <span className="w-6" />
      </header>
      <main className="flex flex-1 flex-col gap-2 px-4 py-4">
        <h2 className="py-4 text-center text-[36px] font-normal leading-tight text-[#38afe8]">ব্যাংক নির্বাচন করুন</h2>
        {bangladeshBanks.map((bank) => (
          <div key={bank.name} className="flex items-center gap-4 border-b border-[#eef1f5] px-1 py-3">
            {bank.logo ? (
              <Image src={bank.logo} alt={`${bank.shortName} logo`} width={96} height={60} className="h-14 w-24 flex-none object-contain" />
            ) : (
              <span className="flex h-14 w-24 flex-none items-center justify-center text-sm font-semibold text-[#38afe8]">
                {bank.initials ?? bank.shortName.split(" ").map((word) => word[0]).join("").slice(0, 3)}
              </span>
            )}
            <span className="text-base font-medium text-[#182431]">{bank.shortName}</span>
          </div>
        ))}
      </main>
    </div>
  )
}
