// 토스 라우트의 문 — 조회(장소 + 사람) · 주문(장소 + 출처 + 사람 + 스위치). 판정 규칙은 guard 의 순수 함수(서버 전용)
import { NextResponse } from 'next/server'
import { assertTossOwner } from '@/lib/tossOwner'
import { readGate, tradeGate, readLimits, type GateResult } from '@/lib/toss/guard'
import { tossClient } from '@/lib/toss/client'
import { ticketStore } from '@/lib/toss/tickets'
import type { FlowDeps } from '@/lib/toss/orderFlow'

const STATUS = { 'not-local': 403, 'not-owner': 403, 'trading-disabled': 409 } as const
export const NO_STORE = { 'Cache-Control': 'no-store' }

export async function assertTossRead(req: Request): Promise<GateResult> {
  const pre = readGate({ env: process.env, host: req.headers.get('host'), ownerOk: true })
  if (!pre.ok) return pre                                   // 이 PC 가 아니면 로그인 확인조차 하지 않는다
  return readGate({ env: process.env, host: req.headers.get('host'), ownerOk: (await assertTossOwner()).ok })
}
export async function assertTossTrade(req: Request): Promise<GateResult> {
  const a = { env: process.env, host: req.headers.get('host'), origin: req.headers.get('origin') }
  const pre = tradeGate({ ...a, ownerOk: true })
  if (!pre.ok && pre.code === 'not-local') return pre
  return tradeGate({ ...a, ownerOk: (await assertTossOwner()).ok })
}
export function gateResponse(g: Extract<GateResult, { ok: false }>) { return NextResponse.json({ error: g.code, message: g.message }, { status: STATUS[g.code], headers: NO_STORE }) }
export function flowDeps(): FlowDeps { return { client: tossClient(), tickets: ticketStore(), limits: readLimits(process.env), now: () => new Date() } }
/** 주문 흐름 오류 → 응답. 결과를 모르는 오류(retryable)는 502, 그 밖은 422 */
export function flowError(e: { code: string; message: string; retryable?: boolean; requestId?: string | null }) {
  return NextResponse.json({ error: e.code, message: e.message, retryable: !!e.retryable, requestId: e.requestId ?? null }, { status: e.retryable ? 502 : 422, headers: NO_STORE })
}
