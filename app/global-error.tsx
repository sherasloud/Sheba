"use client"

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html lang="bn">
      <body style={{ margin: 0, fontFamily: "sans-serif", background: "#fff", color: "#142033" }}>
        <main
          style={{
            minHeight: "100dvh",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
            textAlign: "center",
          }}
        >
          <h1 style={{ fontSize: 24, fontWeight: 600 }}>অ্যাপ চালু করা যায়নি</h1>
          <p style={{ marginTop: 12, color: "#6b7280" }}>পেজটি রিলোড করুন।</p>
          <p style={{ marginTop: 12, fontSize: 12, color: "#9a9da5", wordBreak: "break-word" }}>{error.message}</p>
          <button
            type="button"
            onClick={() => reset()}
            style={{
              marginTop: 24,
              padding: "12px 24px",
              borderRadius: 12,
              border: "none",
              background: "#38afe8",
              color: "#fff",
              fontWeight: 600,
            }}
          >
            আবার চেষ্টা করুন
          </button>
        </main>
      </body>
    </html>
  )
}
