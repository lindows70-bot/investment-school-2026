// 토스 주문 취소 — 선생님이 미체결 목록에서 직접 누른 한 건
import { NextResponse } from 'next/server'
import { assertTossTrade, gateResponse, flowDeps, flowError, NO_STORE } from '@/lib/toss/gate'
import { cancelOrder } from '@/lib/toss/orderFlow'

export const dynamic = 'force-dynamic'

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await assertTossTrade(req)
  if (!g.ok) return gateResponse(g)
  const { id } = await ctx.params
  const r = await cancelOrder(flowDeps(), id)
  return r.ok ? NextResponse.json({ ok: true, orderId: r.orderId }, { headers: NO_STORE }) : flowError(r)
}
