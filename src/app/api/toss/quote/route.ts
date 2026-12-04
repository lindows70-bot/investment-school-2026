// 토스 시세 — 종목 이름 · 현재가 · 호가 5단 · 상/하한가(선생님 PC 전용 · 토스 데이터는 본인만 본다)
import { NextResponse } from 'next/server'
import { assertTossRead, gateResponse, flowDeps, flowError, NO_STORE } from '@/lib/toss/gate'
import { stockView } from '@/lib/toss/orderFlow'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const g = await assertTossRead(req)
  if (!g.ok) return gateResponse(g)
  const deps = flowDeps()
  const sv = await stockView(deps, new URL(req.url).searchParams.get('symbol'))
  if (!sv.ok) return flowError(sv)
  const ob = await deps.client.call<{ timestamp: string | null; asks: { price: string; volume: string }[]; bids: { price: string; volume: string }[] }>({ path: `/api/v1/orderbook?symbol=${encodeURIComponent(sv.view.symbol)}` })
  const side = (a: { price: string; volume: string }[]) => a.slice(0, 5).map(x => ({ price: Number(x.price), volume: Number(x.volume) }))
  return NextResponse.json({ ...sv.view, asks: ob.ok ? side(ob.result.asks) : [], bids: ob.ok ? side(ob.result.bids) : [], orderbookAt: ob.ok ? ob.result.timestamp : null }, { headers: NO_STORE })
}
