"use client"

import { useEffect, useRef, useState } from "react"

// The 7 steps the user follows on camera. A frame is captured at the end of each step.
export const SELFIE_STEPS = [
  "সরাসরি ক্যামেরার দিকে তাকান",
  "ধীরে ডান দিকে মাথা ঘোরান",
  "ধীরে বাম দিকে মাথা ঘোরান",
  "ওপরের দিকে তাকান",
  "নিচের দিকে তাকান",
  "একটু হাসুন",
  "আবার সরাসরি ক্যামেরার দিকে তাকান",
]

const STEP_MS = 1800

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

type Props = {
  onDone: (frames: File[]) => void
  onBack: () => void
}

export default function SelfieVideoCapture({ onDone, onBack }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const framesRef = useRef<File[]>([])
  const [running, setRunning] = useState(false)
  const [index, setIndex] = useState(-1)
  const [error, setError] = useState("")

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
  }

  useEffect(() => stopCamera, [])

  const captureFrame = (): Promise<File | null> =>
    new Promise((resolve) => {
      const video = videoRef.current
      const canvas = canvasRef.current
      if (!video || !canvas || !video.videoWidth) return resolve(null)
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      canvas.getContext("2d")?.drawImage(video, 0, 0)
      canvas.toBlob(
        (blob) => resolve(blob ? new File([blob], `frame-${framesRef.current.length}.jpg`, { type: "image/jpeg" }) : null),
        "image/jpeg",
        0.9,
      )
    })

  const start = async () => {
    setError("")
    framesRef.current = []
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }
    } catch {
      setError("ক্যামেরা চালু করা যায়নি। ক্যামেরার অনুমতি দিন এবং আবার চেষ্টা করুন।")
      return
    }
    setRunning(true)
    for (let i = 0; i < SELFIE_STEPS.length; i++) {
      setIndex(i)
      await wait(STEP_MS)
      const frame = await captureFrame()
      if (!frame) {
        stopCamera()
        setRunning(false)
        setIndex(-1)
        setError("ছবি তোলা যায়নি। আবার চেষ্টা করুন।")
        return
      }
      framesRef.current.push(frame)
    }
    stopCamera()
    setRunning(false)
    setIndex(-1)
    onDone(framesRef.current)
  }

  return (
    <div className="flex w-full max-w-md flex-col items-center gap-4">
      <p className="text-center text-sm text-[#6b7280]">
        ভালো আলোয় বসুন। নির্দেশ অনুযায়ী মাথা ও মুখ নাড়ান। নির্দেশটি স্ক্রিনে দেখানো হবে।
      </p>
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-2xl bg-black">
        <video ref={videoRef} muted playsInline className="h-full w-full -scale-x-100 object-cover" />
        {running && index >= 0 && (
          <div className="absolute inset-x-0 bottom-0 bg-black/60 p-4 text-center text-lg font-semibold text-white">
            {SELFIE_STEPS[index]} ({index + 1}/{SELFIE_STEPS.length})
          </div>
        )}
      </div>
      <canvas ref={canvasRef} className="hidden" />
      {error && <p role="alert" className="text-center text-sm text-red-600">{error}</p>}
      <div className="flex w-full gap-3">
        <button
          type="button"
          onClick={() => { stopCamera(); onBack() }}
          disabled={running}
          className="flex-1 rounded-full border border-[#38b6ff] p-4 text-[#38b6ff] disabled:opacity-50"
        >
          ফিরে যান
        </button>
        <button
          type="button"
          onClick={start}
          disabled={running}
          className="flex-1 rounded-full bg-[#38b6ff] p-4 text-white disabled:opacity-50"
        >
          {running ? "রেকর্ড হচ্ছে…" : "শুরু করুন"}
        </button>
      </div>
    </div>
  )
}
