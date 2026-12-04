// 주문표 — 미리보기에서 검증한 주문 내용을 60초 보관한다. 보내기는 표 번호만 받으므로 확인 화면에서 본 것과 다른 주문이 나갈 수 없다(메모리 · 서버 전용)
import { randomUUID } from 'node:crypto'
import type { Currency, OrderDraft } from '@/lib/toss/guard'

export const TICKET_TTL_MS = 60_000
export interface TicketInput { account: number; symbol: string; name: string; currency: Currency; draft: OrderDraft; body: Record<string, string>; amountKrw: number }
export interface Ticket extends TicketInput { id: string; clientOrderId: string; createdAt: number; expiresAt: number; done: boolean }
export type TicketGet = { ok: true; ticket: Ticket } | { ok: false; code: 'ticket-not-found' | 'ticket-expired' | 'ticket-used'; message: string }
export interface TicketStore { put(t: TicketInput): Ticket; get(id: string): TicketGet; finish(id: string): void }

export function createTicketStore(now: () => number = Date.now): TicketStore {
  const m = new Map<string, Ticket>()
  const sweep = () => { for (const [k, v] of Array.from(m.entries())) if (now() - v.createdAt > TICKET_TTL_MS * 10) m.delete(k) }
  return {
    put(t) {
      sweep()
      const clientOrderId = randomUUID()                      // 36자 — 토스 멱등성 키(10분 유효)
      const createdAt = now()
      const ticket: Ticket = { ...t, body: { ...t.body, clientOrderId }, id: randomUUID(), clientOrderId, createdAt, expiresAt: createdAt + TICKET_TTL_MS, done: false }
      m.set(ticket.id, ticket)
      return ticket
    },
    get(id) {
      const t = m.get(id)
      if (!t) return { ok: false, code: 'ticket-not-found', message: '주문표를 찾을 수 없습니다. 다시 확인해 주세요.' }
      if (t.done) return { ok: false, code: 'ticket-used', message: '이미 처리된 주문표입니다.' }
      if (now() > t.expiresAt) return { ok: false, code: 'ticket-expired', message: '확인 시간이 지났습니다(60초). 다시 확인해 주세요.' }
      return { ok: true, ticket: t }
    },
    finish(id) { const t = m.get(id); if (t) t.done = true },
  }
}

const holder = globalThis as unknown as { __tossTickets?: TicketStore }
export function ticketStore(): TicketStore { return (holder.__tossTickets ??= createTicketStore()) }
