// 토스 주문 창구 상태 — 이 PC 인가 · 선생님인가 · 스위치 · 상한 · 오늘 쓴 금액(화면이 무엇을 보여 줄지 정한다)
import { NextResponse } from 'next/server'
import { assertTossOwner } from '@/lib/tossOwner'
import { isLocalRuntime, readLimits, tradingEnabled } from '@/lib/toss/guard'
import { kstDate, readDay, sumUsedKrw } from '@/lib/toss/orderLog'
import { NO_STORE } from '@/lib/toss/gate'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  if (!isLocalRuntime(process.env, req.headers.get('host'))) return NextResponse.json({ local: false, owner: false, tradingEnabled: false }, { headers: NO_STORE })
  const owner = await assertTossOwner()
  if (!owner.ok) return NextResponse.json({ local: true, owner: false, tradingEnabled: false, ownerConfigured: !!(process.env.TOSS_OWNER_EMAIL ?? '').trim() }, { headers: NO_STORE })
  const limits = readLimits(process.env)
  let usedTodayKrw: number | null = null
  try { usedTodayKrw = sumUsedKrw(readDay(kstDate(new Date()))) } catch { usedTodayKrw = null }
  return NextResponse.json({ local: true, owner: true, tradingEnabled: tradingEnabled(process.env.TOSS_TRADING_ENABLED), keysConfigured: !!process.env.TOSS_API_KEY && !!process.env.TOSS_SECRET_KEY, limits, usedTodayKrw }, { headers: NO_STORE })
}
