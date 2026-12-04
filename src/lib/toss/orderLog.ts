// 토스 주문 기록 — 주문 · 정정 · 취소마다 PC 파일(.toss/orders-YYYY-MM.jsonl)에 한 줄 · 오늘 누적 금액 계산(서버 전용 · 깃/배포 제외)
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

export type LogKind = 'create' | 'modify' | 'cancel'
/** accepted = 토스가 접수 · rejected = 토스가 확정 거부(처리 안 됨) · unknown = 보냈는데 결과를 모름(연결 끊김 · 5xx · 처리 중) */
export type LogOutcome = 'accepted' | 'rejected' | 'unknown'
export interface OrderLogEntry {
  at: string; dateKst: string; kind: LogKind; outcome: LogOutcome
  clientOrderId: string | null; orderId: string | null
  symbol: string; side: string | null; orderType: string | null; quantity: number | null; price: number | null; currency: string | null
  amountKrw: number; tossStatus: number; tossCode: string | null; requestId: string | null
}

export function kstDate(d: Date): string { return new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10) }
const dirOf = (root?: string) => root ?? path.join(process.cwd(), '.toss')
const fileOf = (dateKst: string, root?: string) => path.join(dirOf(root), `orders-${dateKst.slice(0, 7)}.jsonl`)

/** 한 줄 덧붙인다. 못 쓰면 던진다 — 기록 없이 주문을 보내지 않기 위해 호출부가 주문 전에 먼저 부른다 */
export function appendLog(e: OrderLogEntry, root?: string): void {
  mkdirSync(dirOf(root), { recursive: true })
  appendFileSync(fileOf(e.dateKst, root), JSON.stringify(e) + '\n', 'utf8')
}

export function readDay(dateKst: string, root?: string): OrderLogEntry[] {
  const f = fileOf(dateKst, root)
  if (!existsSync(f)) return []
  const out: OrderLogEntry[] = []
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    if (!line.trim()) continue
    try { const e = JSON.parse(line) as OrderLogEntry; if (e.dateKst === dateKst) out.push(e) } catch { /* 깨진 줄은 건너뛴다 */ }
  }
  return out
}

/** 오늘 쓴 금액 — 주문 생성만 센다. 같은 주문표(clientOrderId)는 한 번만: 접수된 적 있으면 센다 · 마지막이 확정 거부면 안 센다 · 그 밖(결과 모름)은 센다 */
export function sumUsedKrw(entries: OrderLogEntry[], excludeClientOrderId?: string | null): number {
  const groups = new Map<string, OrderLogEntry[]>()
  entries.forEach((e, i) => {
    if (e.kind !== 'create') return
    if (excludeClientOrderId && e.clientOrderId === excludeClientOrderId) return
    const k = e.clientOrderId ?? `#${i}`
    const g = groups.get(k); if (g) g.push(e); else groups.set(k, [e])
  })
  let sum = 0
  for (const g of Array.from(groups.values())) {
    const accepted = g.some(e => e.outcome === 'accepted')
    const last = g[g.length - 1]
    if (accepted || last.outcome !== 'rejected') sum += Math.max(...g.map(e => e.amountKrw))
  }
  return sum
}
