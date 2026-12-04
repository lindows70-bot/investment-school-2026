'use client'
// 길게 눌러야 실행되는 버튼 — 스친 클릭 · 엔터 한 번으로는 주문이 나가지 않는다(마우스 · 터치 · 키보드 공통)
import { useEffect, useRef, useState } from 'react'
import { TK, FS, RAD, SP } from '@/lib/theme'

export function HoldButton({ label, holdMs = 1500, color, disabled, onConfirm }: { label: string; holdMs?: number; color: string; disabled?: boolean; onConfirm: () => void }) {
  const [pct, setPct] = useState(0)
  const raf = useRef<number | null>(null), t0 = useRef(0), fired = useRef(false)
  const reset = useRef<ReturnType<typeof setTimeout> | null>(null)
  const stop = () => { if (raf.current != null) cancelAnimationFrame(raf.current); raf.current = null; if (!fired.current) setPct(0) }
  const start = () => {
    if (disabled || raf.current != null) return
    fired.current = false; t0.current = performance.now()
    const tick = () => {
      const p = Math.min(1, (performance.now() - t0.current) / holdMs); setPct(p)
      if (p >= 1) {
        fired.current = true; raf.current = null; onConfirm()
        reset.current = setTimeout(() => setPct(0), 400)      // 다시 보내야 할 때(결과 모름)를 위해 채움 표시를 되돌린다
        return
      }
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
  }
  useEffect(() => () => { if (raf.current != null) cancelAnimationFrame(raf.current); if (reset.current) clearTimeout(reset.current) }, [])
  return (
    <button type="button" disabled={disabled} aria-label={`${label} — ${holdMs / 1000}초 동안 길게 누르기`}
      onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      onKeyDown={e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) start() }} onKeyUp={stop} onBlur={stop}
      style={{ position: 'relative', overflow: 'hidden', width: '100%', minHeight: 56, border: 'none', borderRadius: RAD.md, background: disabled ? TK.line1 : color, color: TK.slate100, fontSize: FS.lg, fontWeight: 800, cursor: disabled ? 'not-allowed' : 'pointer', touchAction: 'none', userSelect: 'none', padding: SP.md }}>
      <span aria-hidden style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: `${pct * 100}%`, background: TK.bg1, opacity: 0.35 }} />
      <span style={{ position: 'relative' }}>{pct > 0 && pct < 1 ? '계속 누르고 계세요…' : label}</span>
    </button>
  )
}
