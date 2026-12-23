"use client"

type NumericKeypadProps = {
  value: string
  onChange: (next: string) => void
  maxLength: number
  disabled?: boolean
}

// Sheba's own number keypad, so the phone's system keyboard does not open.
export function NumericKeypad({ value, onChange, maxLength, disabled = false }: NumericKeypadProps) {
  const press = (digit: string) => {
    if (disabled || value.length >= maxLength) return
    onChange(value + digit)
  }

  const remove = () => {
    if (disabled) return
    onChange(value.slice(0, -1))
  }

  const keyClass =
    "flex h-full max-h-16 w-16 touch-manipulation select-none items-center justify-center text-3xl font-normal text-[#10141c] transition-colors active:scale-95 disabled:opacity-50"

  return (
    <div className="flex min-h-0 flex-1 flex-col pb-[max(env(safe-area-inset-bottom),1rem)] pt-4">
    <div className="mx-auto grid min-h-0 w-full max-w-xs flex-1 grid-cols-3 grid-rows-[repeat(4,minmax(0,1fr))] items-center justify-items-center">
      {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
        <button key={digit} type="button" onClick={() => press(digit)} disabled={disabled} className={keyClass}>
          {digit}
        </button>
      ))}
      <div />
      <button type="button" onClick={() => press("0")} disabled={disabled} className={keyClass}>
        0
      </button>
      <button type="button" aria-label="Delete last digit" onClick={remove} disabled={disabled} className={keyClass}>
        ⌫
      </button>
    </div>
    </div>
  )
}
