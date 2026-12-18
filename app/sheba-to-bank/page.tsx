"use client"

import Link from "next/link"
import { ArrowLeft } from "lucide-react"

export default function BankTransferPage() {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="flex items-center gap-4 bg-[#29a9eb] px-4 py-4 text-white">
        <Link href="/" aria-label="ফিরে যান" className="flex">
          <ArrowLeft className="h-6 w-6" />
        </Link>
        <h1 className="text-lg font-medium">Bank Transfer</h1>
      </header>
      <main className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <p className="text-lg font-medium text-[#151522]">শীঘ্রই আসছে</p>
        <p className="mt-2 text-sm text-gray-500">Sheba wallet থেকে সরাসরি ব্যাংক অ্যাকাউন্টে টাকা পাঠানোর সুবিধা এখনো চালু হয়নি।</p>
      </main>
    </div>
  )
}
