// 토스 호가창 — 현재가 · 호가(매도 · 매수 최대 10단) · 최근 체결 20건. 화면이 1초마다 부른다(MARKET_DATA 초당 15회 한도 안 · 선생님 PC 전용)
import { NextResponse } from 'next/server'
import { assertTossRead, gateResponse, flowDeps, flowError, NO_STORE } from '@/lib/toss/gate'
import { normalizeSymbol } from '@/lib/toss/guard'

export const dynamic = 'force-dynamic'
const n = (v: unknown) => { const x = Number(v); return v == null || !Number.isFinite(x) ? null : x }
type Lv = { price: string; volume: string }

export async function GET(req: Request) {
  const g = await assertTossRead(req)
  if (!g.ok) return gateResponse(g)
  const symbol = normalizeSymbol(new URL(req.url).searchParams.get('symbol'))
  if (!symbol) return NextResponse.json({ error: 'invalid-symbol', message: '종목 코드를 확인해 주세요.' }, { status: 400, headers: NO_STORE })
  const q = encodeURIComponent(symbol)
  const { client } = flowDeps()
  const [price, ob, tr] = await Promise.all([
    client.call<{ timestamp?: string | null; lastPrice: string; currency: string }[]>({ path: `/api/v1/prices?symbols=${q}` }),
    client.call<{ timestamp: string | null; currency: string; asks: Lv[]; bids: Lv[] }>({ path: `/api/v1/orderbook?symbol=${q}` }),
    client.call<{ price: string; volume: string; timestamp: string }[]>({ path: `/api/v1/trades?symbol=${q}&count=20` }),
  ])
  if (!price.ok) return flowError(price)
  const levels = (a: Lv[]) => a.slice(0, 10).map(x => ({ price: n(x.price), volume: n(x.volume) })).filter((x): x is { price: number; volume: number } => x.price != null && x.volume != null)
  const p = price.result[0]
  return NextResponse.json({
    symbol, lastPrice: n(p?.lastPrice), timestamp: p?.timestamp ?? null, currency: p?.currency ?? null,
    asks: ob.ok ? levels(ob.result.asks) : [], bids: ob.ok ? levels(ob.result.bids) : [], orderbookAt: ob.ok ? ob.result.timestamp : null, orderbookError: ob.ok ? null : ob.message,
    trades: tr.ok ? tr.result.map(t => ({ price: n(t.price), volume: n(t.volume), timestamp: t.timestamp })).filter(t => t.price != null) : [], tradesError: tr.ok ? null : tr.message,
  }, { headers: NO_STORE })
}
