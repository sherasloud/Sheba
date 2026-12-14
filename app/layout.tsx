import type React from "react"
import "./globals.css"
import type { Metadata, Viewport } from "next"
import { Noto_Sans_Bengali } from "next/font/google"
import { OrientationLock } from "@/components/orientation-lock"

const notoSansBengali = Noto_Sans_Bengali({
  subsets: ["bengali", "latin"],
  display: "swap",
  preload: true,
})

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  orientation: "portrait",
}

export const metadata: Metadata = {
  title: "সেবা | Sheba",
  description: "সেবা — সহজ, নিরাপদ ও দ্রুত মোবাইল মানি অ্যাপ",
  icons: {
    icon: [
      { url: "/images/sheba-cloud-icon.jpeg", sizes: "192x192", type: "image/jpeg" },
      { url: "/images/sheba-cloud-icon.jpeg", sizes: "512x512", type: "image/jpeg" },
    ],
    apple: [
      { url: "/images/sheba-cloud-icon.jpeg", sizes: "192x192", type: "image/jpeg" },
      { url: "/images/sheba-cloud-icon.jpeg", sizes: "512x512", type: "image/jpeg" },
    ],
    shortcut: "/images/sheba-cloud-icon.jpeg",
  },
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Sheba",
  },
  formatDetection: {
    telephone: false,
  },
  other: {
    "mobile-web-app-capable": "yes",
    "apple-mobile-web-app-capable": "yes",
    "apple-mobile-web-app-status-bar-style": "default",
    "apple-mobile-web-app-title": "Sheba",
    "application-name": "Sheba",
    "msapplication-TileColor": "#29a9eb",
    "msapplication-config": "none",
    "screen-orientation": "portrait-primary",
  },
    generator: 'v0.app'
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Main layout component for Sheba mobile app
  return (
    <html lang="en" className="bg-white text-gray-900">
      <body className={`${notoSansBengali.className} antialiased bg-white min-h-screen`}>
        <OrientationLock />
        <main className="app-shell flex-1">{children}</main>
      </body>
    </html>
  )
}
