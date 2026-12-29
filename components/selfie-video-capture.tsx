"use client"

import { useEffect, useRef, useState } from "react"

type Check = "look" | "smile" | "blink"

// Six steps. Each one moves on automatically once the face shows the action.
export const SELFIE_STEPS: { text: string; check: Check }[] = [
  { text: "সরাসরি ক্যামেরার দিকে তাকান", check: "look" },
  { text: "একটু হাসুন", check: "smile" },
  { text: "চোখ বন্ধ করে আবার খুলুন", check: "blink" },
  { text: "সরাসরি ক্যামেরার দিকে তাকান", check: "look" },
  { text: "আবার একটু হাসুন", check: "smile" },
  { text: "শেষবার সরাসরি তাকান", check: "look" },
]

// MediaPipe Face Landmarker, loaded in the browser only when the user starts.
const VISION_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14"
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task"
const HOLD_FRAMES = 3 // the action must show for this many frames in a row
const HINT_AFTER_MS = 12000

type Category = { categoryName: string; score: number }
type Active = { check: Check; hold: number; blinkClosed: boolean; resolve: () => void }

const score = (cats: Category[], names: string[]) => {
  const values = names.map((n) => cats.find((c) => c.categoryName === n)?.score ?? 0)
  return values.reduce((a, b) => a + b, 0) / values.length
}

const smileScore = (cats: Category[]) => score(cats, ["mouthSmileLeft", "mouthSmileRight"])
const blinkScore = (cats: Category[]) => score(cats, ["eyeBlinkLeft", "eyeBlinkRight"])
const turnedScore = (cats: Category[]) =>
  Math.max(
    ...["eyeLookInLeft", "eyeLookOutLeft", "eyeLookUpLeft", "eyeLookDownLeft", "eyeLookInRight", "eyeLookOutRight", "eyeLookUpRight", "eyeLookDownRight"].map(
      (n) => cats.find((c) => c.categoryName === n)?.score ?? 0,
    ),
  )

function actionShown(active: Active, cats: Category[]): boolean {
  if (active.check === "smile") return smileScore(cats) > 0.5
  if (active.check === "look") return turnedScore(cats) < 0.35 && smileScore(cats) < 0.3 && blinkScore(cats) < 0.3
  // blink: eyes must close, then open again
  const blink = blinkScore(cats)
  if (blink > 0.5) active.blinkClosed = true
  return active.blinkClosed && blink < 0.2
}

type Props = {
  onDone: (frames: File[]) => void
  onBack: () => void
}

export default function SelfieVideoCapture({ onDone, onBack }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const framesRef = useRef<File[]>([])
  const landmarkerRef = useRef<{ detectForVideo: (v: HTMLVideoElement, t: number) => { faceBlendshapes?: { categories: Category[] }[] } } | null>(null)
  const activeRef = useRef<Active | null>(null)
  const rafRef = useRef<number | null>(null)
  const [running, setRunning] = useState(false)
  const [index, setIndex] = useState(-1)
  const [stepDone, setStepDone] = useState(false)
  const [hint, setHint] = useState(false)
  const [error, setError] = useState("")

  const stopCamera = () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
    activeRef.current = null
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

  const loadLandmarker = async () => {
    if (landmarkerRef.current) return
    const vision = await import(/* webpackIgnore: true */ `${VISION_URL}/+esm`)
    const fileset = await vision.FilesetResolver.forVisionTasks(`${VISION_URL}/wasm`)
    const options = {
      baseOptions: { modelAssetPath: MODEL_URL },
      runningMode: "VIDEO",
      numFaces: 1,
      outputFaceBlendshapes: true,
    }
    try {
      landmarkerRef.current = await vision.FaceLandmarker.createFromOptions(fileset, { ...options, baseOptions: { ...options.baseOptions, delegate: "GPU" } })
    } catch {
      landmarkerRef.current = await vision.FaceLandmarker.createFromOptions(fileset, { ...options, baseOptions: { ...options.baseOptions, delegate: "CPU" } })
    }
  }

  const detectLoop = () => {
    const landmarker = landmarkerRef.current
    const video = videoRef.current
    const active = activeRef.current
    if (landmarker && video && video.readyState >= 2 && active) {
      const result = landmarker.detectForVideo(video, performance.now())
      const cats = result.faceBlendshapes?.[0]?.categories ?? []
      active.hold = cats.length && actionShown(active, cats) ? active.hold + 1 : 0
      if (active.hold >= HOLD_FRAMES) {
        activeRef.current = null
        active.resolve()
      }
    }
    rafRef.current = requestAnimationFrame(detectLoop)
  }

  const waitForAction = (check: Check) =>
    new Promise<void>((resolve) => {
      activeRef.current = { check, hold: -20, blinkClosed: false, resolve } // short lead-in so the instruction is read first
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
    try {
      await loadLandmarker()
    } catch {
      stopCamera()
      setError("মুখ শনাক্তকরণ চালু করা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।")
      return
    }
    setRunning(true)
    rafRef.current = requestAnimationFrame(detectLoop)
    for (let i = 0; i < SELFIE_STEPS.length; i++) {
      setIndex(i)
      setHint(false)
      const hintTimer = setTimeout(() => setHint(true), HINT_AFTER_MS)
      await waitForAction(SELFIE_STEPS[i].check)
      clearTimeout(hintTimer)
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
      await new Promise((resolve) => setTimeout(resolve, 700))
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
      <p className="text-center text-base text-[#6b7280]">ভালো আলোয় বসুন। নির্দেশ অনুযায়ী মুখ দেখান।</p>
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
        <div className="flex flex-col items-center gap-2">
          <p className="text-center text-lg font-semibold text-[#40b4f2]">
            {SELFIE_STEPS[index].text} ({index + 1}/{SELFIE_STEPS.length})
          </p>
          {hint && <p className="text-center text-sm text-[#6b7280]">নির্দেশটি স্পষ্টভাবে করুন, মুখ ক্যামেরার মাঝখানে রাখুন।</p>}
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
          {running ? "যাচাই হচ্ছে…" : "শুরু করুন"}
        </button>
      </div>
    </div>
  )
}
