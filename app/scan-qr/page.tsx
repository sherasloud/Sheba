"use client"

import { useState, useEffect, useRef } from "react"
import { ArrowLeft, QrCode, Share2, Download } from "lucide-react"
import jsQR from "jsqr"
import QRCode from "qrcode"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import VerificationRequired from "@/components/verification-required"
import { isAdminPhone } from "@/lib/account-manager"

export default function ScanQRPage() {
  // null until localStorage is read, so an unverified screen never flashes first
  const [isVerified, setIsVerified] = useState<boolean | null>(null)
  const [showScanner, setShowScanner] = useState(false)
  const [showQRShare, setShowQRShare] = useState(false)
  const [userName, setUserName] = useState("User")
  const [phoneNumber, setPhoneNumber] = useState("")

  const searchParams = useSearchParams()
  const mode = searchParams.get("mode")

  useEffect(() => {
    // Check verification status immediately without loading state
    const userData = localStorage.getItem("userData")
    const storedVerified = localStorage.getItem("isVerified")
    const storedPhone = localStorage.getItem("phoneNumber")
    const storedName = localStorage.getItem("userName")

    let verified = false
    let phone = ""
    let name = "User"

    if (userData) {
      const user = JSON.parse(userData)
      verified = user.isVerified || false
      phone = user.phoneNumber || ""
      name = user.fullName || "User"
    }

    if (storedVerified) {
      verified = storedVerified === "true"
    }
    if (storedPhone) {
      phone = storedPhone
    }
    if (storedName) {
      name = storedName
    }

    // Admin QR access is separate from the user's identity-verification record.
    if (isAdminPhone(phone)) {
      verified = true
    }

    setIsVerified(verified)
    setPhoneNumber(phone)
    setUserName(name)

    // localStorage can be stale (e.g. an old "false"), so the server's record decides.
    if (phone && !isAdminPhone(phone)) {
      fetch(`/api/verification-status?phone=${encodeURIComponent(phone)}`)
        .then((response) => (response.ok ? response.json() : null))
        .then((result) => {
          if (result?.success === true) setIsVerified(result.data?.nidVerified === true)
        })
        .catch(() => {})
    }

    // If mode is "scan", show scanner immediately
    if (mode === "scan") {
      setShowScanner(true)
    }
    // If mode is "share", show QR share immediately
    else if (mode === "share") {
      setShowQRShare(true)
    }
  }, [mode])

  if (isVerified === null) {
    return <div className="flex h-screen items-center justify-center bg-white text-[#29a9eb]">লোড হচ্ছে...</div>
  }

  // Show verification required screen for unverified users
  if (!isVerified) {
    return <VerificationRequired title="QR Code" />
  }

  if (showScanner) {
    return <QRScanner onBack={() => setShowScanner(false)} />
  }

  if (showQRShare) {
    return <QRShare onBack={() => setShowQRShare(false)} userName={userName} phoneNumber={phoneNumber} />
  }

  return (
    <div className="flex flex-col h-screen" style={{ backgroundColor: "#1FBFFF" }}>
      <div className="text-white p-4 flex items-center justify-start">
        <Link href="/" className="mr-4">
          <ArrowLeft size={24} />
        </Link>
        <div className="text-xl font-medium">QR কোড</div>
      </div>

      <div className="flex-1 bg-white rounded-t-3xl p-6 flex flex-col items-center justify-center">
        <div className="w-24 h-24 bg-gradient-to-br from-blue-100 to-cyan-100 rounded-full flex items-center justify-center mb-8 shadow-md">
          <QrCode size={48} className="text-[#1FBFFF]" />
        </div>

        <h2 className="text-2xl font-bold mb-2 text-gray-800">QR কোড অপশন</h2>
        <p className="text-center text-gray-600 mb-10">QR কোড দিয়ে কি করতে চান?</p>

        <div className="w-full space-y-4">
          <button
            onClick={() => setShowScanner(true)}
            className="bg-[#1FBFFF] text-white py-4 px-8 rounded-full w-full flex items-center justify-center text-lg font-medium hover:shadow-lg transition"
          >
            <QrCode size={20} className="mr-3" />
            স্ক্যান করুন
          </button>

          <button
            onClick={() => setShowQRShare(true)}
            className="bg-gradient-to-r from-green-400 to-cyan-400 text-white py-4 px-8 rounded-full w-full flex items-center justify-center text-lg font-medium hover:shadow-lg transition"
          >
            <Share2 size={20} className="mr-3" />
            শেয়ার করুন
          </button>
        </div>
      </div>
    </div>
  )
}

// QR Share Component - Shows user's QR code for receiving money
function QRShare({ onBack, userName, phoneNumber }: { onBack: () => void; userName: string; phoneNumber: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [isAdmin, setIsAdmin] = useState(false)

  useEffect(() => {
    generateQRCode()
    const adminUsers = ["01709783145", "01930314459"]
    setIsAdmin(adminUsers.includes(phoneNumber))
  }, [phoneNumber])

  const generateQRCode = async () => {
    if (!canvasRef.current || !phoneNumber) return

    const qrData = JSON.stringify({
      type: "sheba_receive_money",
      name: userName,
      phone: phoneNumber,
      account: `SHEBA${phoneNumber}`,
      version: "1.0",
    })

    await QRCode.toCanvas(canvasRef.current, qrData, {
      width: 300,
      margin: 2,
      errorCorrectionLevel: "H",
      color: { dark: "#111827", light: "#ffffff" },
    })
  }

  const downloadQR = () => {
    if (!canvasRef.current) return

    const link = document.createElement("a")
    link.download = `sheba-qr-${phoneNumber}.png`
    link.href = canvasRef.current.toDataURL()
    link.click()
  }

  const shareQR = async () => {
    if (!canvasRef.current) return

    try {
      const canvas = canvasRef.current
      canvas.toBlob(async (blob) => {
        if (blob) {
          const file = new File([blob], `sheba-qr-${phoneNumber}.png`, { type: "image/png" })

          if (navigator.share) {
            await navigator.share({
              title: "My Sheba QR Code",
              text: `Send money to ${userName} using this QR code`,
              files: [file],
            })
          } else {
            // Fallback - copy to clipboard or download
            downloadQR()
          }
        }
      })
    } catch (error) {
      console.error("Share failed:", error)
      downloadQR()
    }
  }

  return (
    <div className="flex flex-col h-screen" style={{ backgroundColor: "#1FBFFF" }}>
      <div className="text-white p-4 flex items-center">
        <button onClick={onBack} className="mr-4">
          <ArrowLeft size={24} />
        </button>
        <div className="text-xl font-medium">আপনার QR কোড</div>
      </div>

      <div className="flex-1 bg-white rounded-t-3xl p-6 flex flex-col items-center overflow-y-auto">
        <div className="bg-gradient-to-br from-blue-50 to-cyan-50 rounded-2xl shadow-lg p-8 mb-8 w-full">
          <div className="flex justify-center">
            <canvas
              ref={canvasRef}
              className="border-2 border-blue-200 rounded-xl"
              style={{ maxWidth: "90%", height: "auto" }}
            />
          </div>
        </div>

        <div className="text-center mb-8 w-full">
          <h3 className="text-2xl font-bold mb-2 text-gray-800">{userName}</h3>
          <p className="text-lg text-[#1FBFFF] font-semibold">{phoneNumber}</p>
          <p className="text-sm text-gray-500 mt-3">এই QR কোড স্ক্যান করে আমাকে টাকা পাঠান</p>
        </div>

        <div className="w-full space-y-3">
          <button
            onClick={shareQR}
            className="bg-[#1FBFFF] text-white py-4 px-6 rounded-full w-full flex items-center justify-center font-semibold text-lg hover:shadow-lg transition"
          >
            <Share2 size={20} className="mr-2" />
            শেয়ার করুন
          </button>

          <button
            onClick={downloadQR}
            className="bg-gray-300 text-gray-700 py-4 px-6 rounded-full w-full flex items-center justify-center font-semibold text-lg hover:bg-gray-400 transition"
          >
            <Download size={20} className="mr-2" />
            ডাউনলোড করুন
          </button>
        </div>

        {isAdmin && (
          <Link href="/development-app" className="w-full mt-8">
            <button className="bg-gradient-to-r from-purple-500 to-pink-500 text-white py-4 px-6 rounded-full w-full flex items-center justify-center font-semibold text-lg hover:shadow-lg transition">
              ⚙️ Admin Panel
            </button>
          </Link>
        )}
      </div>
    </div>
  )
}

// Universal QR Scanner - Clean interface, handles all transaction types
function QRScanner({ onBack }: { onBack: () => void }) {
  const [isProcessing, setIsProcessing] = useState(false)
  const [hasPermission, setHasPermission] = useState<boolean | null>(null)
  const [error, setError] = useState("")
  const [lastScanTime, setLastScanTime] = useState(0)
  const [detectedType, setDetectedType] = useState("")
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const scanningRef = useRef<boolean>(false)
  const [cameraOn, setCameraOn] = useState(false)

  // Camera stays off until the user asks for it; it is released when the page closes.
  useEffect(() => {
    return () => {
      stopCamera()
    }
  }, [])

  const startCamera = async () => {
    setCameraOn(true)
    try {
      // Stop any existing stream first
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
      }

      const constraints = {
        video: {
          facingMode: { ideal: "environment" }, // Try back camera, fallback to any
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false, // Don't request audio
      }

      let stream: MediaStream | null = null
      
      try {
        // Try with ideal constraints first
        stream = await navigator.mediaDevices.getUserMedia(constraints)
      } catch (err) {
        // Fallback: try without ideal facingMode
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          })
        } catch (err2) {
          // Last resort: bare minimum
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          })
        }
      }

      streamRef.current = stream
      if (videoRef.current && stream) {
        videoRef.current.srcObject = stream
        try {
          await videoRef.current.play()
        } catch (playErr) {
          console.error("[v0] Video play error:", playErr)
        }

        // Start scanning. The metadata event can fire before this handler is attached (play() resolves
        // after it), so scanning also starts directly here; scanQRCode ignores the second call.
        videoRef.current.onloadedmetadata = () => {
          setTimeout(() => {
            scanQRCode()
          }, 300)
        }
        setTimeout(() => {
          scanQRCode()
        }, 500)
      }
      setHasPermission(true)
      setError("")
    } catch (err: any) {
      console.error("[v0] Camera access error:", err)
      
      // Better error messaging
      let errorMsg = "Camera access is required to scan QR codes. Please allow camera permission."
      
      if (err.name === "NotAllowedError") {
        errorMsg = "📱 Camera permission denied. Enable in your browser settings: Settings > Permissions > Camera"
      } else if (err.name === "NotFoundError") {
        errorMsg = "❌ No camera device found on this device"
      } else if (err.name === "NotReadableError") {
        errorMsg = "⚠️ Camera is in use by another application. Please close it and try again."
      } else if (err.name === "OverconstrainedError") {
        errorMsg = "⚠️ Camera does not support required settings. Using default settings..."
      }
      
      setError(errorMsg)
      setHasPermission(false)
    }
  }

  const stopCamera = () => {
    scanningRef.current = false
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
  }

  const scanQRCode = () => {
    if (!videoRef.current || !canvasRef.current || scanningRef.current) return

    scanningRef.current = true
    const video = videoRef.current
    const canvas = canvasRef.current
    const context = canvas.getContext("2d")

    if (!context) return

    const scan = () => {
      if (!scanningRef.current || isProcessing) return

      if (video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
        context.drawImage(video, 0, 0, canvas.width, canvas.height)

        const imageData = context.getImageData(0, 0, canvas.width, canvas.height)

        const now = Date.now()
        if (now - lastScanTime > 500) {
          const qrResult = detectQRCode(imageData)
          if (qrResult) {
            setLastScanTime(now)
            handleScanResult(qrResult)
            return
          }
          setLastScanTime(now)
        }
      }

      if (scanningRef.current && !isProcessing) {
        requestAnimationFrame(scan)
      }
    }

    scan()
  }

  const detectQRCode = (imageData: ImageData): string | null => {
    try {
      const result = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: "attemptBoth",
      })
      return result?.data ?? null
    } catch {
      return null
    }
  }

  const handleScanResult = (data: string) => {
    if (isProcessing) return

    setIsProcessing(true)
    scanningRef.current = false
    stopCamera()

    try {
      const parsedData = JSON.parse(data) as {
        type?: unknown
        phone?: unknown
        name?: unknown
        service?: unknown
      }
      const qrType = typeof parsedData.type === "string" ? parsedData.type : ""
      const phone = typeof parsedData.phone === "string" ? parsedData.phone : ""
      const name = typeof parsedData.name === "string" ? parsedData.name.trim().slice(0, 80) : ""
      const serviceType = qrType.startsWith("sheba_") ? qrType.slice("sheba_".length) : ""
      const routes: Record<string, string> = {
        receive_money: "/send-money",
        send_money: "/send-money",
        cashout: "/cashout",
        payment: "/payment",
        add_money: "/add-money",
      }
      const route = routes[serviceType]

      if (!route || !/^01\d{9}$/.test(phone)) {
        throw new Error("Unsupported Sheba QR code")
      }

      setDetectedType(typeof parsedData.service === "string" ? parsedData.service : serviceType)
      const params = new URLSearchParams({
        recipient: phone,
        name: name || `প্রাপক ${phone.slice(-4)}`,
        from: "qr_scan",
        step: "2",
      })

      window.location.href = `${route}?${params.toString()}`
    } catch (error) {
      // Non-Sheba QR (e.g. Binance): show a message and keep scanning instead of a blocking alert.
      setError("এই QR কোডটি Sheba-র নয়। Sheba QR স্ক্যান করুন।")
      setIsProcessing(false)
      startCamera()
    }
  }

  if (!cameraOn) {
    return (
      <div className="flex flex-col h-screen bg-white">
        <div className="bg-[#29a9eb] text-white p-4 flex items-center">
          <button onClick={onBack} className="mr-4">
            <ArrowLeft size={24} />
          </button>
          <div className="text-xl font-medium">Scan QR Code</div>
        </div>
        <div className="p-6 flex flex-col items-center justify-center flex-1">
          <QrCode size={64} className="mb-4 text-[#29a9eb]" />
          <p className="text-gray-600 mb-6 text-center">QR কোড স্ক্যান করতে ক্যামেরা চালু করুন</p>
          <button onClick={startCamera} className="bg-[#29a9eb] text-white py-3 px-6 rounded-md w-full">
            ক্যামেরা চালু করুন
          </button>
        </div>
      </div>
    )
  }

  if (hasPermission === false) {
    return (
      <div className="flex flex-col h-screen bg-white">
        <div className="bg-[#29a9eb] text-white p-4 flex items-center">
          <button onClick={onBack} className="mr-4">
            <ArrowLeft size={24} />
          </button>
          <div className="text-xl font-medium">Scan QR Code</div>
        </div>

        <div className="p-6 flex flex-col items-center justify-center flex-1">
          <div className="text-center mb-6">
            <QrCode size={64} className="mx-auto mb-4 text-[#29a9eb]" />
            <h2 className="text-xl font-bold mb-2">Camera Permission Required</h2>
            <p className="text-gray-600 mb-4">{error}</p>
            <button onClick={startCamera} className="bg-[#29a9eb] text-white py-3 px-6 rounded-md w-full">
              Allow Camera Access
            </button>
          </div>

        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-screen bg-white">
      <div className="bg-[#29a9eb] text-white p-4 flex items-center">
        <button onClick={onBack} className="mr-4">
          <ArrowLeft size={24} />
        </button>
        <div className="text-xl font-medium">Scan QR Code</div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center gap-6 bg-white p-6">
        <div className="flex items-center rounded-full border border-[#b9e6fb] bg-white px-4 py-2 text-sm text-[#29a9eb] shadow-sm">
          <div className="mr-2 h-2 w-2 rounded-full bg-green-500 animate-pulse"></div>
          {isProcessing ? `Processing ${detectedType}...` : "Ready to scan"}
        </div>

        <div className="relative h-72 w-72 overflow-hidden rounded-3xl border-4 border-[#40b4f2] bg-white">
          <video ref={videoRef} className="h-full w-full object-cover" playsInline muted />
          <canvas ref={canvasRef} className="hidden" />

          <div className="absolute inset-0 flex items-center justify-center">
            <div className="relative h-56 w-56 rounded-2xl border-2 border-white">
              <div className="absolute top-0 left-0 h-8 w-8 rounded-tl-lg border-t-4 border-l-4 border-green-500"></div>
              <div className="absolute top-0 right-0 h-8 w-8 rounded-tr-lg border-t-4 border-r-4 border-green-500"></div>
              <div className="absolute bottom-0 left-0 h-8 w-8 rounded-bl-lg border-b-4 border-l-4 border-green-500"></div>
              <div className="absolute bottom-0 right-0 h-8 w-8 rounded-br-lg border-b-4 border-r-4 border-green-500"></div>
            </div>
          </div>
        </div>

        <p className="text-center text-base text-[#6b7280]">
          QR কোডটি বাক্সের মধ্যে রাখুন
        </p>

        {error && (
          <div className="w-full max-w-sm rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-center text-sm text-red-700">
            {error}
          </div>
        )}
      </div>
    </div>
  )
}
