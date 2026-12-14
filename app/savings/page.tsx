"use client"

import { useEffect, useState } from "react"
import { ArrowDownToLine, ArrowLeft, ArrowRight, Clock3, Plus, Target, Wallet } from "lucide-react"
import Link from "next/link"

type SavingsGoal = {
  id: number
  name: string
  targetAmount: number
  currentAmount: number
  deadline?: string
}

export default function SavingsPage() {
  const [goals, setGoals] = useState<SavingsGoal[]>([])
  const [savingsTotal, setSavingsTotal] = useState(0)

  useEffect(() => {
    try {
      const storedGoals = JSON.parse(localStorage.getItem("savingsGoals") || "[]")
      const validGoals = Array.isArray(storedGoals) ? storedGoals : []
      const totalFromGoals = validGoals.reduce((sum, goal) => sum + (Number(goal.currentAmount) || 0), 0)
      const legacyTotal = Number(localStorage.getItem("savingsBalance")) || 0

      setGoals(validGoals)
      setSavingsTotal(totalFromGoals || legacyTotal)
    } catch {
      setGoals([])
      setSavingsTotal(Number(localStorage.getItem("savingsBalance")) || 0)
    }
  }, [])

  return (
    <main className="min-h-[100dvh] bg-slate-50 text-slate-900">
      <header className="flex items-center gap-4 bg-[#1FBFFF] px-5 py-4 text-white">
        <Link href="/" aria-label="হোমে ফিরুন" className="rounded-full p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
          <ArrowLeft aria-hidden="true" />
        </Link>
        <h1 className="text-xl font-semibold">আমার সঞ্চয়</h1>
      </header>

      <div className="mx-auto flex w-full max-w-lg flex-col gap-5 px-5 py-6">
        <section className="rounded-3xl bg-[#1FBFFF] p-6 text-white shadow-sm" aria-labelledby="savings-total-heading">
          <div className="flex items-center gap-2 text-sm text-white/90">
            <Wallet aria-hidden="true" size={18} />
            <h2 id="savings-total-heading">মোট সঞ্চয়</h2>
          </div>
          <p className="mt-3 text-4xl font-bold">৳ {savingsTotal.toLocaleString("en-BD")}</p>
          <p className="mt-3 text-sm leading-relaxed text-white/90">আপনার লক্ষ্য ও জমার অগ্রগতি এখানে দেখুন</p>
        </section>

        <div className="grid grid-cols-2 gap-3">
          <Link href="/savings/create/name" className="flex min-h-28 flex-col justify-between rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 transition hover:ring-[#1FBFFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1FBFFF]">
            <span className="flex size-10 items-center justify-center rounded-full bg-sky-50 text-[#1FBFFF]"><Plus aria-hidden="true" /></span>
            <span className="font-semibold">নতুন সঞ্চয় তৈরি</span>
          </Link>
          <Link href="/savings/goals" className="flex min-h-28 flex-col justify-between rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 transition hover:ring-[#1FBFFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1FBFFF]">
            <span className="flex size-10 items-center justify-center rounded-full bg-sky-50 text-[#1FBFFF]"><Target aria-hidden="true" /></span>
            <span className="font-semibold">লক্ষ্য ও জমা</span>
          </Link>
          <Link href="/savings/history" className="flex min-h-28 flex-col justify-between rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 transition hover:ring-[#1FBFFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1FBFFF]">
            <span className="flex size-10 items-center justify-center rounded-full bg-sky-50 text-[#1FBFFF]"><Clock3 aria-hidden="true" /></span>
            <span className="font-semibold">লেনদেনের ইতিহাস</span>
          </Link>
          <Link href="/savings/withdraw" className="flex min-h-28 flex-col justify-between rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 transition hover:ring-[#1FBFFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1FBFFF]">
            <span className="flex size-10 items-center justify-center rounded-full bg-sky-50 text-[#1FBFFF]"><ArrowDownToLine aria-hidden="true" /></span>
            <span className="font-semibold">সঞ্চয় তুলুন</span>
          </Link>
        </div>

        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200" aria-labelledby="goals-heading">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 id="goals-heading" className="text-lg font-semibold">আপনার লক্ষ্য</h2>
            <Link href="/savings/goals" className="flex items-center gap-1 text-sm font-medium text-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1FBFFF]">
              সব দেখুন <ArrowRight aria-hidden="true" size={16} />
            </Link>
          </div>

          {goals.length ? (
            <ul className="flex flex-col gap-4">
              {goals.slice(0, 3).map((goal) => {
                const target = Number(goal.targetAmount) || 0
                const current = Number(goal.currentAmount) || 0
                const progress = target > 0 ? Math.min((current / target) * 100, 100) : 0

                return (
                  <li key={goal.id} className="rounded-xl border border-slate-200 p-4">
                    <div className="mb-3 flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-semibold">{goal.name}</h3>
                        <p className="mt-1 text-sm text-slate-600">৳ {current.toLocaleString("en-BD")} / ৳ {target.toLocaleString("en-BD")}</p>
                      </div>
                      <span className="text-sm font-medium text-sky-700">{progress.toFixed(0)}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label={`${goal.name} অগ্রগতি`} aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
                      <div className="h-full rounded-full bg-[#1FBFFF] transition-[width]" style={{ width: `${progress}%` }} />
                    </div>
                    <Link href={`/savings/goals/contribute?id=${goal.id}`} className="mt-3 inline-flex min-h-10 items-center text-sm font-semibold text-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1FBFFF]">
                      এই লক্ষ্যে জমা দিন <ArrowRight aria-hidden="true" size={16} className="ml-1" />
                    </Link>
                  </li>
                )
              })}
            </ul>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center">
              <p className="font-medium">এখনও কোনো সঞ্চয় লক্ষ্য নেই</p>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">প্রথম লক্ষ্যটি তৈরি করে সঞ্চয় শুরু করুন।</p>
              <Link href="/savings/create/name" className="mt-4 inline-flex min-h-11 items-center justify-center rounded-full bg-[#1FBFFF] px-5 font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#1FBFFF]">
                লক্ষ্য তৈরি করুন
              </Link>
            </div>
          )}
        </section>

        <p className="text-center text-xs leading-relaxed text-slate-500">সঞ্চয়ের তথ্য এই ডিভাইসে সংরক্ষিত থাকে।</p>
      </div>
    </main>
  )
}
