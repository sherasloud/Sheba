"use client"

import { useEffect, useRef, useState } from "react"

// The 7 steps the user follows on camera. A frame is captured at the end of each step.
export const SELFIE_STEPS = [
  "সরাসরি ক্যামেরার দিকে তাকান",
  "একটু হাসুন",
  "চোখ বন্ধ করে আবার খুলুন",
  "সরাসরি ক্যামেরার দিকে তাকান",
  "আবার একটু হাসুন",
  "শেষবার সরাসরি তাকান",
]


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
  const [stepDone, setStepDone] = useState(false)
  const tapRef = useRef<(() => void) | null>(null)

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
      // Move on only when the user taps "ধাপ সম্পন্ন" after doing the action.
      await new Promise<void>((resolve) => { tapRef.current = resolve })
      const frame = await captureFrame()
      if (!frame) {
        stopCamera()
        setRunning(false)
        setIndex(-1)
        setError("ছবি তোলা যায়নি। আবার চেষ্টা করুন।")
        return
      }
      framesRef.current.push(frame)
      setStepDone(true)
      await wait(700)
      setStepDone(false)
    }
    stopCamera()
    setRunning(false)
    setIndex(-1)
    onDone(framesRef.current)
  }

  return (
    <div className="flex w-full max-w-md flex-col items-center gap-6 bg-white">
      <div className="text-center text-4xl font-semibold text-[#40b4f2]">
        সেবা <span aria-hidden>☁</span>
      </div>
      <p className="text-center text-base text-[#6b7280]">
        ভালো আলোয় বসুন। নির্দেশ অনুযায়ী মুখ দেখান।
      </p>
      <div className="relative h-72 w-72 overflow-hidden rounded-full border-4 border-[#40b4f2] bg-[#40b4f2]">
        <video ref={videoRef} muted playsInline className="h-full w-full -scale-x-100 object-cover" />
        {stepDone && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/70">
            <svg viewBox="0 0 24 24" className="h-24 w-24 text-[#40b4f2]" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-label="ধাপ সম্পন্ন">
              <circle cx="12" cy="12" r="10" fill="currentColor" fillOpacity="0.15" />
              <path d="M7 12.5l3.2 3.2L17 9" />
            </svg>
          </div>
        )}
      </div>
      {running && index >= 0 && (
        <div className="flex flex-col items-center gap-3">
          <p className="text-center text-lg font-semibold text-[#40b4f2]">
            {SELFIE_STEPS[index]} ({index + 1}/{SELFIE_STEPS.length})
          </p>
          {!stepDone && (
            <button
              type="button"
              onClick={() => { tapRef.current?.(); tapRef.current = null }}
              className="rounded-full bg-[#40b4f2] px-8 py-3 text-white"
            >
              ধাপ সম্পন্ন
            </button>
          )}
        </div>
      )}
      <canvas ref={canvasRef} className="hidden" />
      {error && <p role="alert" className="text-center text-sm text-red-600">{error}</p>}
      <div className="flex w-full gap-3">
        <button
          type="button"
          onClick={() => { stopCamera(); onBack() }}
          disabled={running}
          className="flex-1 rounded-full border border-[#40b4f2] p-4 text-[#40b4f2] disabled:opacity-50"
        >
          ফিরে যান
        </button>
        <button
          type="button"
          onClick={start}
          disabled={running}
          className="flex-1 rounded-full bg-[#40b4f2] p-4 text-white disabled:opacity-50"
        >
          {running ? "রেকর্ড হচ্ছে…" : "শুরু করুন"}
        </button>
      </div>
    </div>
  )
}
