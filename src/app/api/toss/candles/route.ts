// 토스 캔들 — 일봉(1d) · 1분봉(1m) 최근 200개를 오래된 순으로(선생님 PC 전용 · 주문 화면 차트용)
import { NextResponse } from 'next/server'
import { assertTossRead, gateResponse, flowDeps, flowError, NO_STORE } from '@/lib/toss/gate'
import { normalizeSymbol } from '@/lib/toss/guard'

export const dynamic = 'force-dynamic'
const n = (v: unknown) => { const x = Number(v); return v == null || !Number.isFinite(x) ? null : x }
type C = { timestamp: string; openPrice: string; highPrice: string; lowPrice: string; closePrice: string; volume: string }

export async function GET(req: Request) {
  const g = await assertTossRead(req)
  if (!g.ok) return gateResponse(g)
  const sp = new URL(req.url).searchParams
  const symbol = normalizeSymbol(sp.get('symbol'))
  const interval = sp.get('interval') === '1m' ? '1m' : '1d'
  if (!symbol) return NextResponse.json({ error: 'invalid-symbol', message: '종목 코드를 확인해 주세요.' }, { status: 400, headers: NO_STORE })
  const r = await flowDeps().client.call<{ candles: C[] }>({ path: `/api/v1/candles?symbol=${encodeURIComponent(symbol)}&interval=${interval}&count=200` })
  if (!r.ok) return flowError(r)
  // 토스는 최신순으로 준다 → 차트는 오래된 순이어야 한다
  const candles = [...r.result.candles].reverse().map(c => ({ t: c.timestamp, o: n(c.openPrice), h: n(c.highPrice), l: n(c.lowPrice), c: n(c.closePrice), v: n(c.volume) ?? 0 }))
    .filter(c => c.o != null && c.h != null && c.l != null && c.c != null)
  return NextResponse.json({ symbol, interval, candles }, { headers: NO_STORE })
}
