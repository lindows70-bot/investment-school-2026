// 토스 주문 정정 — 바뀐 금액으로 1회 상한을 다시 잰 뒤에만 보낸다
import { NextResponse } from 'next/server'
import { assertTossTrade, gateResponse, flowDeps, flowError, NO_STORE } from '@/lib/toss/gate'
import { modifyOrder } from '@/lib/toss/orderFlow'

export const dynamic = 'force-dynamic'

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await assertTossTrade(req)
  if (!g.ok) return gateResponse(g)
  const { id } = await ctx.params
  const b = await req.json().catch(() => null) as Record<string, unknown> | null
  if (!b) return NextResponse.json({ error: 'invalid-request', message: '요청을 읽지 못했습니다.' }, { status: 400, headers: NO_STORE })
  const r = await modifyOrder(flowDeps(), id, { orderType: b.orderType, quantity: b.quantity, price: b.price })
  return r.ok ? NextResponse.json({ ok: true, orderId: r.orderId }, { headers: NO_STORE }) : flowError(r)
}
