"use client"

import CardCheckoutForm from "@/components/card-checkout-form"

// Design preview only: not linked from Add Money and not connected to any payment API.
export default function CardCheckoutPreview() {
  return (
    <div className="mx-auto flex h-[100dvh] max-w-md flex-col bg-white">
      <p className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-900">ডিজাইন নমুনা। আসল কার্ড নম্বর দেবেন না।</p>
      <header className="flex items-center justify-center py-4">
        <img src="/images/sheba-headline-logo.jpeg" alt="সেবা" className="h-10 w-auto object-contain" />
      </header>
      <CardCheckoutForm
        amount={5000}
        onSubmit={async () => ({ ok: false, message: "ফর্ম ঠিক আছে। পেমেন্ট এখনো যুক্ত হয়নি, কোনো টাকা কাটা হয়নি।" })}
      />
    </div>
  )
}
