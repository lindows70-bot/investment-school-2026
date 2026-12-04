// 토스 주문 흐름 — 미리보기(검증 + 주문표) · 주문표 보내기 · 정정 · 취소. 토스 주문 주소를 부르는 곳은 이 파일뿐이다(의존성 주입 · 서버 전용)
import { type Currency, type Limits, type OrderDraft, type OrderType, normalizeSymbol, tossOrderBody, validateDraft } from '@/lib/toss/guard'
import type { TossClient, TossErr } from '@/lib/toss/client'
import type { TicketStore } from '@/lib/toss/tickets'
import { appendLog, kstDate, readDay, sumUsedKrw, type LogKind, type LogOutcome, type OrderLogEntry } from '@/lib/toss/orderLog'

export interface FlowDeps { client: TossClient; tickets: TicketStore; limits: Limits; now: () => Date; logRoot?: string }
export type FlowErr = { ok: false; code: string; message: string; retryable?: boolean; requestId?: string | null }

const num = (v: unknown): number | null => { const n = typeof v === 'string' ? Number(v.replace(/,/g, '')) : typeof v === 'number' ? v : NaN; return Number.isFinite(n) ? n : null }
const tossFail = (e: TossErr): FlowErr => ({ ok: false, code: e.code, message: e.message, requestId: e.requestId })
const ORDER_ID = /^[A-Za-z0-9_-]{1,128}$/

/** 종합매매(BROKERAGE) 계좌 하나 — 10분 기억. 계좌번호는 끝 4자리만 밖으로 낸다 */
const acct = globalThis as unknown as { __tossAcct?: { seq: number; last4: string; at: number } }
export async function brokerageAccount(deps: Pick<FlowDeps, 'client' | 'now'>): Promise<{ ok: true; seq: number; last4: string } | FlowErr> {
  const c = acct.__tossAcct
  if (c && Math.abs(deps.now().getTime() - c.at) < 10 * 60_000) return { ok: true, seq: c.seq, last4: c.last4 }
  const r = await deps.client.call<{ accountNo: string; accountSeq: number; accountType: string }[]>({ path: '/api/v1/accounts' })
  if (!r.ok) return tossFail(r)
  const a = r.result.find(x => x.accountType === 'BROKERAGE')
  if (!a) return { ok: false, code: 'no-brokerage-account', message: '종합매매 계좌를 찾지 못했습니다.' }
  const last4 = String(a.accountNo).slice(-4)
  acct.__tossAcct = { seq: a.accountSeq, last4, at: deps.now().getTime() }
  return { ok: true, seq: a.accountSeq, last4 }
}

export interface StockView { symbol: string; name: string; market: string; currency: Currency; lastPrice: number; timestamp: string | null; upperLimitPrice: number | null; lowerLimitPrice: number | null; usdKrw: number | null; suspended: boolean }
/** 종목 한 건의 주문 판단 재료 — 이름 · 통화 · 현재가 · 상/하한가 · (미국이면) 환율 */
export async function stockView(deps: Pick<FlowDeps, 'client'>, rawSymbol: unknown): Promise<{ ok: true; view: StockView } | FlowErr> {
  const symbol = normalizeSymbol(rawSymbol)
  if (!symbol) return { ok: false, code: 'invalid-symbol', message: '종목 코드를 확인해 주세요.' }
  const q = encodeURIComponent(symbol)
  const [info, price, limits] = await Promise.all([
    deps.client.call<{ symbol: string; name: string; market: string; status: string; currency: string; koreanMarketDetail?: { krxTradingSuspended?: boolean; nxtTradingSuspended?: boolean } | null }[]>({ path: `/api/v1/stocks?symbols=${q}` }),
    deps.client.call<{ symbol: string; timestamp?: string | null; lastPrice: string; currency: string }[]>({ path: `/api/v1/prices?symbols=${q}` }),
    deps.client.call<{ upperLimitPrice: string | null; lowerLimitPrice: string | null }>({ path: `/api/v1/price-limits?symbol=${q}` }),
  ])
  if (!info.ok) return tossFail(info)
  if (!price.ok) return tossFail(price)
  const s = info.result[0], p = price.result[0]
  if (!s || !p) return { ok: false, code: 'stock-not-found', message: '종목을 찾을 수 없습니다.' }
  if (s.currency !== 'KRW' && s.currency !== 'USD') return { ok: false, code: 'unsupported-currency', message: '지원하지 않는 통화의 종목입니다.' }
  let usdKrw: number | null = null
  if (s.currency === 'USD') {
    const fx = await deps.client.call<{ rate: string }>({ path: '/api/v1/exchange-rate?baseCurrency=USD&quoteCurrency=KRW' })
    usdKrw = fx.ok ? num(fx.result.rate) : null
  }
  const k = s.koreanMarketDetail
  return { ok: true, view: {
    symbol: s.symbol, name: s.name, market: s.market, currency: s.currency, lastPrice: num(p.lastPrice) ?? 0, timestamp: p.timestamp ?? null,
    upperLimitPrice: limits.ok ? num(limits.result.upperLimitPrice) : null, lowerLimitPrice: limits.ok ? num(limits.result.lowerLimitPrice) : null,
    usdKrw, suspended: s.status !== 'ACTIVE' || !!(k && k.krxTradingSuspended && k.nxtTradingSuspended),
  } }
}

export interface PreviewSummary {
  ticketId: string; expiresAt: number; accountLast4: string
  symbol: string; name: string; currency: Currency; side: 'BUY' | 'SELL'; orderType: OrderType; quantity: number; price: number | null
  refPrice: number; amountNative: number; amountKrw: number; usdKrw: number | null; commissionEst: number | null
  buyingPower: number | null; sellableQuantity: number | null; remainingDailyKrw: number; maxOrderKrw: number; warnings: string[]
}
function usedToday(deps: FlowDeps, excludeClientOrderId?: string | null): number { return sumUsedKrw(readDay(kstDate(deps.now()), deps.logRoot), excludeClientOrderId) }

/** 미리보기 — 검증을 전부 통과한 주문만 주문표가 된다. 토스 주문 주소는 부르지 않는다 */
export async function previewOrder(deps: FlowDeps, input: { symbol: unknown; side: unknown; orderType: unknown; quantity: unknown; price?: unknown }): Promise<{ ok: true; summary: PreviewSummary } | FlowErr> {
  const sv = await stockView(deps, input.symbol)
  if (!sv.ok) return sv
  const v = sv.view
  if (v.suspended) return { ok: false, code: 'stock-suspended', message: '거래가 정지됐거나 상장 상태가 아닌 종목입니다.' }
  // 형식 검사는 validateDraft 가 한다(문자열 수량 · 가격을 여기서 숫자로 바꿔 주지 않는다)
  const draft: OrderDraft = { symbol: v.symbol, side: input.side as OrderDraft['side'], orderType: input.orderType as OrderType, quantity: input.quantity as number, price: input.price == null ? null : (input.price as number) }
  const used = usedToday(deps)
  const chk = validateDraft(draft, { currency: v.currency, lastPrice: v.lastPrice, upperLimitPrice: v.upperLimitPrice, usdKrw: v.usdKrw, limits: deps.limits, usedTodayKrw: used })
  if (!chk.ok) return { ok: false, code: chk.code, message: chk.message }
  const account = await brokerageAccount(deps)
  if (!account.ok) return account
  const warnings: string[] = []
  let buyingPower: number | null = null, sellableQuantity: number | null = null
  if (draft.side === 'BUY') {
    const bp = await deps.client.call<{ cashBuyingPower: string }>({ path: `/api/v1/buying-power?currency=${v.currency}`, account: account.seq })
    buyingPower = bp.ok ? num(bp.result.cashBuyingPower) : null
    if (buyingPower == null) warnings.push('매수 가능 금액을 받지 못했습니다.')
    else if (chk.amountNative > buyingPower) warnings.push(v.currency === 'USD' ? '달러 매수 가능 금액보다 큽니다(자동 환전 없음).' : '매수 가능 금액보다 큽니다.')
  } else {
    const sq = await deps.client.call<{ sellableQuantity: string }>({ path: `/api/v1/sellable-quantity?symbol=${encodeURIComponent(v.symbol)}`, account: account.seq })
    if (!sq.ok) return tossFail(sq)
    sellableQuantity = num(sq.result.sellableQuantity)
    if (sellableQuantity == null || draft.quantity > sellableQuantity) return { ok: false, code: 'over-sellable', message: `판매 가능 수량(${sellableQuantity ?? 0}주)보다 많습니다.` }
  }
  const cm = await deps.client.call<{ marketCountry: string; commissionRate: string }[]>({ path: '/api/v1/commissions', account: account.seq })
  const rate = cm.ok ? num(cm.result.find(x => x.marketCountry === (v.currency === 'USD' ? 'US' : 'KR'))?.commissionRate) : null
  const commissionEst = rate == null ? null : Math.round(chk.amountNative * rate * 100) / 100
  if (draft.orderType === 'MARKET') warnings.push('시장가는 표시된 가격과 다르게 체결될 수 있습니다(금액은 현재가 × 1.1 로 쟀습니다).')
  const ticket = deps.tickets.put({ account: account.seq, symbol: v.symbol, name: v.name, currency: v.currency, draft, body: tossOrderBody(draft, ''), amountKrw: chk.amountKrw })
  return { ok: true, summary: {
    ticketId: ticket.id, expiresAt: ticket.expiresAt, accountLast4: account.last4,
    symbol: v.symbol, name: v.name, currency: v.currency, side: draft.side, orderType: draft.orderType, quantity: draft.quantity, price: draft.price ?? null,
    refPrice: chk.refPrice, amountNative: chk.amountNative, amountKrw: chk.amountKrw, usdKrw: v.usdKrw, commissionEst,
    buyingPower, sellableQuantity, remainingDailyKrw: Math.max(0, deps.limits.maxDailyKrw - used - chk.amountKrw), maxOrderKrw: deps.limits.maxOrderKrw, warnings,
  } }
}

function entry(deps: FlowDeps, kind: LogKind, outcome: LogOutcome, f: Partial<OrderLogEntry> & { symbol: string }): OrderLogEntry {
  const d = deps.now()
  return { at: d.toISOString(), dateKst: kstDate(d), kind, outcome, clientOrderId: null, orderId: null, side: null, orderType: null, quantity: null, price: null, currency: null, amountKrw: 0, tossStatus: 0, tossCode: null, requestId: null, ...f }
}
/** 결과를 모르는 응답 — 연결 실패(0) · 5xx · 속도 제한(429) · 처리 중(409 request-in-progress) */
const isUnknown = (e: TossErr) => e.status === 0 || e.status >= 500 || e.status === 429 || e.code === 'request-in-progress'

/** 주문표 보내기 — 보내기 직전 하루 상한을 다시 재고, 기록을 먼저 쓴 뒤에만 토스로 보낸다 */
export async function sendTicket(deps: FlowDeps, ticketId: unknown): Promise<{ ok: true; orderId: string } | FlowErr> {
  if (typeof ticketId !== 'string') return { ok: false, code: 'ticket-not-found', message: '주문표를 찾을 수 없습니다. 다시 확인해 주세요.' }
  const g = deps.tickets.get(ticketId)
  if (!g.ok) return { ok: false, code: g.code, message: g.message }
  const t = g.ticket
  const used = usedToday(deps, t.clientOrderId)
  if (used + t.amountKrw > deps.limits.maxDailyKrw) { deps.tickets.finish(t.id); return { ok: false, code: 'over-daily-limit', message: '하루 상한을 넘습니다. 오늘은 더 주문할 수 없습니다.' } }
  const base = { clientOrderId: t.clientOrderId, symbol: t.symbol, side: t.draft.side, orderType: t.draft.orderType, quantity: t.draft.quantity, price: t.draft.price ?? null, currency: t.currency, amountKrw: t.amountKrw }
  try { appendLog(entry(deps, 'create', 'unknown', base), deps.logRoot) }
  catch { return { ok: false, code: 'log-unavailable', message: '주문 기록을 쓸 수 없어 주문을 보내지 않았습니다(.toss 폴더 확인).' } }
  const r = await deps.client.call<{ orderId: string }>({ method: 'POST', path: '/api/v1/orders', account: t.account, body: t.body })
  if (r.ok) {
    deps.tickets.finish(t.id)
    try { appendLog(entry(deps, 'create', 'accepted', { ...base, orderId: r.result.orderId, tossStatus: r.status }), deps.logRoot) } catch { /* 접수는 됐다 — 앞줄(unknown)이 누적에 남는다 */ }
    return { ok: true, orderId: r.result.orderId }
  }
  const unknown = isUnknown(r)
  if (!unknown) deps.tickets.finish(t.id)
  try { appendLog(entry(deps, 'create', unknown ? 'unknown' : 'rejected', { ...base, tossStatus: r.status, tossCode: r.code, requestId: r.requestId }), deps.logRoot) } catch { /* 앞줄이 남아 있다 */ }
  return { ok: false, code: r.code, message: unknown ? `${r.message} — 접수됐는지 알 수 없습니다. 미체결 목록을 확인하고, 없으면 같은 화면에서 다시 보내세요(중복 주문이 되지 않습니다).` : r.message, retryable: unknown, requestId: r.requestId }
}

async function logged<T>(deps: FlowDeps, kind: 'modify' | 'cancel', f: Partial<OrderLogEntry> & { symbol: string; orderId: string }, run: () => Promise<{ ok: true; status: number; result: T } | TossErr>): Promise<{ ok: true; result: T } | FlowErr> {
  try { appendLog(entry(deps, kind, 'unknown', f), deps.logRoot) }
  catch { return { ok: false, code: 'log-unavailable', message: '주문 기록을 쓸 수 없어 요청을 보내지 않았습니다(.toss 폴더 확인).' } }
  const r = await run()
  try { appendLog(entry(deps, kind, r.ok ? 'accepted' : isUnknown(r) ? 'unknown' : 'rejected', { ...f, tossStatus: r.status, tossCode: r.ok ? null : r.code, requestId: r.ok ? null : r.requestId }), deps.logRoot) } catch { /* 앞줄이 남아 있다 */ }
  return r.ok ? { ok: true, result: r.result } : { ...tossFail(r), retryable: isUnknown(r) }
}

export async function cancelOrder(deps: FlowDeps, orderId: unknown): Promise<{ ok: true; orderId: string } | FlowErr> {
  if (typeof orderId !== 'string' || !ORDER_ID.test(orderId)) return { ok: false, code: 'invalid-order-id', message: '주문 번호가 올바르지 않습니다.' }
  const account = await brokerageAccount(deps)
  if (!account.ok) return account
  const r = await logged<{ orderId: string }>(deps, 'cancel', { symbol: '-', orderId }, () => deps.client.call<{ orderId: string }>({ method: 'POST', path: `/api/v1/orders/${orderId}/cancel`, account: account.seq, body: {} }))
  return r.ok ? { ok: true, orderId: r.result.orderId } : r
}

/** 정정 — 원주문을 읽어 종목 · 통화 · 방향을 확인하고, 바뀐 금액으로 1회 상한만 다시 잰다(하루 누적 제외) */
export async function modifyOrder(deps: FlowDeps, orderId: unknown, change: { orderType: unknown; quantity?: unknown; price?: unknown }): Promise<{ ok: true; orderId: string } | FlowErr> {
  if (typeof orderId !== 'string' || !ORDER_ID.test(orderId)) return { ok: false, code: 'invalid-order-id', message: '주문 번호가 올바르지 않습니다.' }
  const account = await brokerageAccount(deps)
  if (!account.ok) return account
  const cur = await deps.client.call<{ symbol: string; side: 'BUY' | 'SELL'; quantity: string; currency: string }>({ path: `/api/v1/orders/${orderId}`, account: account.seq })
  if (!cur.ok) return tossFail(cur)
  const sv = await stockView(deps, cur.result.symbol)
  if (!sv.ok) return sv
  const v = sv.view
  const isUs = v.currency === 'USD'
  const quantity = isUs ? num(cur.result.quantity) : (change.quantity as number)      // 미국은 수량 정정 불가 — 원주문 수량으로 금액만 잰다
  const draft: OrderDraft = { symbol: v.symbol, side: cur.result.side, orderType: change.orderType as OrderType, quantity: quantity as number, price: change.price == null ? null : (change.price as number) }
  const chk = validateDraft(draft, { currency: v.currency, lastPrice: v.lastPrice, upperLimitPrice: v.upperLimitPrice, usdKrw: v.usdKrw, limits: deps.limits, usedTodayKrw: 0, excludeDaily: true })
  if (!chk.ok) return { ok: false, code: chk.code, message: chk.message }
  const body: Record<string, string> = { orderType: draft.orderType }
  if (!isUs) body.quantity = String(draft.quantity)
  if (draft.orderType === 'LIMIT' && draft.price != null) body.price = String(draft.price)
  const r = await logged<{ orderId: string }>(deps, 'modify', { symbol: v.symbol, orderId, side: draft.side, orderType: draft.orderType, quantity: draft.quantity, price: draft.price ?? null, currency: v.currency }, () => deps.client.call<{ orderId: string }>({ method: 'POST', path: `/api/v1/orders/${orderId}/modify`, account: account.seq, body }))
  return r.ok ? { ok: true, orderId: r.result.orderId } : r
}
