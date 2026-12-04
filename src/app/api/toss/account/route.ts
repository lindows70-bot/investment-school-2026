// 토스 계좌 — 보유 종목 · 매수 가능 금액(원 · 달러). 계좌번호는 끝 4자리만(선생님 PC 전용)
import { NextResponse } from 'next/server'
import { assertTossRead, gateResponse, flowDeps, flowError, NO_STORE } from '@/lib/toss/gate'
import { brokerageAccount } from '@/lib/toss/orderFlow'

export const dynamic = 'force-dynamic'
const n = (v: unknown) => { const x = Number(v); return v == null || !Number.isFinite(x) ? null : x }

export async function GET(req: Request) {
  const g = await assertTossRead(req)
  if (!g.ok) return gateResponse(g)
  const deps = flowDeps()
  const a = await brokerageAccount(deps)
  if (!a.ok) return flowError(a)
  const [h, krw, usd] = await Promise.all([
    deps.client.call<{ items: { symbol: string; name: string; currency: string; quantity: string; lastPrice: string; averagePurchasePrice: string; profitLoss?: { rate?: string } }[] }>({ path: '/api/v1/holdings', account: a.seq }),
    deps.client.call<{ cashBuyingPower: string }>({ path: '/api/v1/buying-power?currency=KRW', account: a.seq }),
    deps.client.call<{ cashBuyingPower: string }>({ path: '/api/v1/buying-power?currency=USD', account: a.seq }),
  ])
  if (!h.ok) return flowError(h)
  return NextResponse.json({
    accountLast4: a.last4,
    buyingPower: { krw: krw.ok ? n(krw.result.cashBuyingPower) : null, usd: usd.ok ? n(usd.result.cashBuyingPower) : null },
    holdings: h.result.items.map(i => ({ symbol: i.symbol, name: i.name, currency: i.currency, quantity: n(i.quantity), lastPrice: n(i.lastPrice), avgPrice: n(i.averagePurchasePrice), profitRate: n(i.profitLoss?.rate) })),
  }, { headers: NO_STORE })
}
