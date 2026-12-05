'use client'
// 주문 화면 가격 차트 — 토스 캔들(일봉 · 1분봉 최근 200개)을 캔들 + 거래량으로. 한국식 색(오름 빨강 · 내림 파랑) · 1분봉 시각은 한국 시간
import { useEffect, useRef, useState } from 'react'
import { createChart, CandlestickSeries, HistogramSeries, ColorType, type IChartApi, type ISeriesApi, type Time, type UTCTimestamp } from 'lightweight-charts'
import { TK, FS, RAD, SP } from '@/lib/theme'

type Iv = '1d' | '1m'
interface Candle { t: string; o: number; h: number; l: number; c: number; v: number }
const KST = 9 * 3600

/** 일봉은 거래일 날짜 그대로, 1분봉은 한국 시간으로 보이게 9시간 밀어 둔다(차트는 시각을 UTC 로 그린다) */
const toTime = (iv: Iv, iso: string): Time => (iv === '1d' ? iso.slice(0, 10) : (Math.floor(Date.parse(iso) / 1000) + KST) as UTCTimestamp) as Time

export function PriceChart({ symbol, currency }: { symbol: string | null; currency: 'KRW' | 'USD' }) {
  const [iv, setIv] = useState<Iv>('1d')
  const [candles, setCandles] = useState<Candle[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const box = useRef<HTMLDivElement | null>(null)
  const chart = useRef<IChartApi | null>(null)
  const price = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const vol = useRef<ISeriesApi<'Histogram'> | null>(null)
  const fitKey = useRef('')

  // 차트 틀은 한 번만 만든다
  useEffect(() => {
    if (!box.current) return
    const c = createChart(box.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: TK.card }, textColor: TK.sub, fontSize: FS.micro, attributionLogo: false },
      grid: { vertLines: { color: TK.grid }, horzLines: { color: TK.grid } },
      rightPriceScale: { borderColor: TK.border },
      timeScale: { borderColor: TK.border, timeVisible: true, secondsVisible: false },
      crosshair: { horzLine: { color: TK.line4 }, vertLine: { color: TK.line4 } },
    })
    price.current = c.addSeries(CandlestickSeries, { upColor: TK.red400, downColor: TK.blue400, wickUpColor: TK.red400, wickDownColor: TK.blue400, borderVisible: false })
    vol.current = c.addSeries(HistogramSeries, { priceScaleId: '', priceFormat: { type: 'volume' } })
    c.priceScale('').applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } })
    price.current.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.24 } })
    chart.current = c
    return () => { c.remove(); chart.current = null; price.current = null; vol.current = null }
  }, [])

  // 종목 · 봉 단위가 바뀌면 받고, 탭이 보일 때만 주기적으로 다시 받는다(1분봉 1분 · 일봉 5분)
  useEffect(() => {
    setCandles(null); setErr(null)
    if (!symbol) return
    let alive = true; let timer: ReturnType<typeof setTimeout> | null = null
    const load = async () => {
      if (document.visibilityState === 'visible') {
        try {
          const r = await fetch(`/api/toss/candles?symbol=${encodeURIComponent(symbol)}&interval=${iv}`, { cache: 'no-store' })
          const j = await r.json().catch(() => null) as { candles?: Candle[]; message?: string } | null
          if (!alive) return
          if (r.ok && j?.candles) { setCandles(j.candles); setErr(null) } else setErr(j?.message ?? '차트를 받지 못했습니다.')
        } catch { if (alive) setErr('차트를 받지 못했습니다.') }
      }
      if (alive) timer = setTimeout(load, iv === '1m' ? 60_000 : 300_000)
    }
    load()
    return () => { alive = false; if (timer) clearTimeout(timer) }
  }, [symbol, iv])

  useEffect(() => {
    if (!price.current || !vol.current) return
    const cs = candles ?? []
    price.current.setData(cs.map(c => ({ time: toTime(iv, c.t), open: c.o, high: c.h, low: c.l, close: c.c })))
    vol.current.setData(cs.map(c => ({ time: toTime(iv, c.t), value: c.v, color: c.c >= c.o ? TK.red300 : TK.blue300 })))
    price.current.applyOptions({ priceFormat: { type: 'price', precision: currency === 'USD' ? 2 : 0, minMove: currency === 'USD' ? 0.01 : 1 } })
    const key = `${symbol}:${iv}`
    if (cs.length && fitKey.current !== key) { chart.current?.timeScale().fitContent(); fitKey.current = key }
  }, [candles, iv, currency, symbol])

  const tab = (v: Iv, label: string) => (
    <button key={v} type="button" aria-pressed={iv === v} onClick={() => setIv(v)}
      style={{ minHeight: 36, padding: `0 ${SP.md}px`, border: 'none', borderRadius: RAD.xs, background: iv === v ? TK.bg10 : 'transparent', color: iv === v ? TK.slate100 : TK.sub, fontSize: FS.tiny, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{label}</button>
  )
  const note = !symbol ? '종목을 고르면 차트가 뜹니다.' : err ? err : candles == null ? '차트를 불러오는 중…' : candles.length === 0 ? '이 구간에 봉이 없습니다(장이 열리지 않은 날 등).' : null
  return (
    <section aria-label="가격 차트" style={{ background: TK.card, border: `1px solid ${TK.border}`, borderRadius: RAD.lg, padding: SP.md, display: 'flex', flexDirection: 'column', gap: SP.sm, minWidth: 0, flex: '999 1 360px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: SP.sm, flexWrap: 'wrap' }}>
        <span style={{ fontSize: FS.body, fontWeight: 800, color: TK.slate100 }}>차트</span>
        <div role="group" aria-label="봉 단위" style={{ display: 'flex', gap: SP.xs, background: TK.bg3, borderRadius: RAD.sm, padding: SP.xs }}>{tab('1d', '일봉')}{tab('1m', '1분봉')}</div>
      </div>
      <div style={{ position: 'relative', height: 340 }}>
        <div ref={box} style={{ position: 'absolute', inset: 0 }} />
        {note && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: FS.tiny, color: TK.sub, textAlign: 'center', padding: SP.lg, pointerEvents: 'none' }}>{note}</div>}
      </div>
      <span style={{ fontSize: FS.micro, color: TK.sub }}>토스 캔들 · 최근 200개{iv === '1m' ? ' · 한국 시간' : ' · 수정주가'} · 빨강 = 오름 · 파랑 = 내림</span>
    </section>
  )
}
