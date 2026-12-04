// 토스 주문 미리보기 — 검증을 통과한 주문만 60초짜리 주문표가 된다(토스 주문 주소는 부르지 않는다)
import { NextResponse } from 'next/server'
import { assertTossTrade, gateResponse, flowDeps, flowError, NO_STORE } from '@/lib/toss/gate'
import { previewOrder } from '@/lib/toss/orderFlow'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const g = await assertTossTrade(req)
  if (!g.ok) return gateResponse(g)
  const b = await req.json().catch(() => null) as Record<string, unknown> | null
  if (!b) return NextResponse.json({ error: 'invalid-request', message: '요청을 읽지 못했습니다.' }, { status: 400, headers: NO_STORE })
  const r = await previewOrder(flowDeps(), { symbol: b.symbol, side: b.side, orderType: b.orderType, quantity: b.quantity, price: b.price })
  return r.ok ? NextResponse.json(r.summary, { headers: NO_STORE }) : flowError(r)
}
