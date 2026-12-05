// 토스 주문 — GET 미체결/오늘 종료 목록 · POST 주문표 보내기(선생님 PC 전용 · 사람이 확인한 주문만)
import { NextResponse } from 'next/server'
import { assertTossRead, assertTossTrade, gateResponse, flowDeps, flowError, NO_STORE } from '@/lib/toss/gate'
import { brokerageAccount, sendTicket } from '@/lib/toss/orderFlow'

export const dynamic = 'force-dynamic'
const n = (v: unknown) => { const x = Number(v); return v == null || !Number.isFinite(x) ? null : x }
interface TossOrder { orderId: string; symbol: string; side: string; orderType: string; status: string; price: string | null; quantity: string; currency: string; orderedAt: string; execution?: { filledQuantity?: string; averageFilledPrice?: string | null } }

export async function GET(req: Request) {
  const g = await assertTossRead(req)
  if (!g.ok) return gateResponse(g)
  const status = new URL(req.url).searchParams.get('status') === 'CLOSED' ? 'CLOSED' : 'OPEN'
  const deps = flowDeps()
  const a = await brokerageAccount(deps)
  if (!a.ok) return flowError(a)
  // 끝난 주문은 날짜 조건 없이 최근 20건 — 2026-12-05 실측: from/to 를 오늘(또는 최근 7일)로 주면 오늘 14:42 에 낸 PSLV 시험 주문(CANCELED)이 빠지고, 조건을 빼면 맨 위에 나왔다
  const r = await deps.client.call<{ orders: TossOrder[] }>({ path: status === 'OPEN' ? '/api/v1/orders?status=OPEN' : '/api/v1/orders?status=CLOSED&limit=20', account: a.seq })
  if (!r.ok) return flowError(r)
  return NextResponse.json({ status, orders: r.result.orders.map(o => ({ orderId: o.orderId, symbol: o.symbol, side: o.side, orderType: o.orderType, status: o.status, price: n(o.price), quantity: n(o.quantity), currency: o.currency, orderedAt: o.orderedAt, filledQuantity: n(o.execution?.filledQuantity), avgFilledPrice: n(o.execution?.averageFilledPrice) })) }, { headers: NO_STORE })
}

export async function POST(req: Request) {
  const g = await assertTossTrade(req)
  if (!g.ok) return gateResponse(g)
  const body = await req.json().catch(() => null) as { ticketId?: unknown } | null
  const r = await sendTicket(flowDeps(), body?.ticketId)
  return r.ok ? NextResponse.json({ ok: true, orderId: r.orderId }, { headers: NO_STORE }) : flowError(r)
}
