// 토스 종목 정보 — 이름 · 시장 · 통화 · 현재가 · 상/하한가 · (미국이면) 환율(선생님 PC 전용 · 토스 데이터는 본인만 본다). 호가 · 체결은 /api/toss/book
import { NextResponse } from 'next/server'
import { assertTossRead, gateResponse, flowDeps, flowError, NO_STORE } from '@/lib/toss/gate'
import { stockView } from '@/lib/toss/orderFlow'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const g = await assertTossRead(req)
  if (!g.ok) return gateResponse(g)
  const sv = await stockView(flowDeps(), new URL(req.url).searchParams.get('symbol'))
  if (!sv.ok) return flowError(sv)
  return NextResponse.json(sv.view, { headers: NO_STORE })
}
