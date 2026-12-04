// 토스 주문 창구의 안전장치 순수 함수 — 스위치 · 장소 · 상한 · 주문 초안 검증 · 원화 환산 · 문 판정(네트워크 · 파일 접근 없음)

export type Side = 'BUY' | 'SELL'
export type OrderType = 'LIMIT' | 'MARKET'
export type Currency = 'KRW' | 'USD'
export interface OrderDraft { symbol: string; side: Side; orderType: OrderType; quantity: number; price?: number | null }
export interface Limits { maxOrderKrw: number; maxDailyKrw: number }
export const DEFAULT_LIMITS: Limits = { maxOrderKrw: 1_000_000, maxDailyKrw: 5_000_000 }
/** 시장가 주문의 금액 판정에 쓰는 여유(현재가 × 1.1) — 체결가가 현재가보다 높을 수 있어서 */
export const MARKET_BUFFER = 1.1

type Env = Record<string, string | undefined>

/** 스위치 — 정확히 'true' 일 때만. 공백 · 대문자 · 줄 끝 주석이 붙은 값은 전부 꺼짐 */
export function tradingEnabled(v: string | undefined): boolean { return v === 'true' }

export function isLocalHost(host: string | null | undefined): boolean {
  if (!host) return false
  const h = host.trim().toLowerCase()
  const name = h.startsWith('[') ? h.slice(0, h.indexOf(']') + 1) : h.split(':')[0]
  return name === 'localhost' || name === '127.0.0.1' || name === '[::1]'
}
/** 이 PC 에서 도는가 — 배포 환경(VERCEL)이면 host 와 상관없이 아니다 */
export function isLocalRuntime(env: Env, host: string | null | undefined): boolean { return !env.VERCEL && isLocalHost(host) }
/** 요청을 보낸 화면이 이 PC 의 앱인가 — 다른 사이트가 localhost 로 쏘는 요청을 막는다 */
export function isLocalOrigin(origin: string | null | undefined): boolean {
  if (!origin) return false
  try { const u = new URL(origin); return (u.protocol === 'http:' || u.protocol === 'https:') && isLocalHost(u.host) } catch { return false }
}

export type GateCode = 'not-local' | 'not-owner' | 'trading-disabled'
export type GateResult = { ok: true } | { ok: false; code: GateCode; message: string }
const GATE_KO: Record<GateCode, string> = {
  'not-local': '주문 창구는 선생님 PC 에서만 열립니다.',
  'not-owner': '선생님 계정으로 로그인해야 합니다.',
  'trading-disabled': '주문 스위치가 꺼져 있습니다(조회만 가능).',
}
const fail = (code: GateCode): GateResult => ({ ok: false, code, message: GATE_KO[code] })
/** 조회 문 — 장소 + 사람 */
export function readGate(a: { env: Env; host: string | null | undefined; ownerOk: boolean }): GateResult {
  if (!isLocalRuntime(a.env, a.host)) return fail('not-local')
  if (!a.ownerOk) return fail('not-owner')
  return { ok: true }
}
/** 주문 문 — 장소(host + 출처) → 사람 → 스위치 */
export function tradeGate(a: { env: Env; host: string | null | undefined; origin: string | null | undefined; ownerOk: boolean }): GateResult {
  if (!isLocalRuntime(a.env, a.host) || !isLocalOrigin(a.origin)) return fail('not-local')
  if (!a.ownerOk) return fail('not-owner')
  if (!tradingEnabled(a.env.TOSS_TRADING_ENABLED)) return fail('trading-disabled')
  return { ok: true }
}

/** 상한 — 환경변수가 없거나 못 읽는 값이면 기본값(풀리는 쪽으로 틀리지 않는다) */
export function readLimits(env: Env): Limits {
  const num = (v: string | undefined, d: number) => { const n = Number(v); return v != null && v.trim() !== '' && Number.isFinite(n) && n > 0 ? Math.floor(n) : d }
  return { maxOrderKrw: num(env.TOSS_MAX_ORDER_KRW, DEFAULT_LIMITS.maxOrderKrw), maxDailyKrw: num(env.TOSS_MAX_DAILY_KRW, DEFAULT_LIMITS.maxDailyKrw) }
}

/** 심볼 정리 — 토스 허용 문자(영문 · 숫자 · '.' · '-')만, 최대 12자. 아니면 null */
export function normalizeSymbol(s: unknown): string | null {
  if (typeof s !== 'string') return null
  const t = s.trim().toUpperCase()
  return /^[A-Z0-9][A-Z0-9.\-]{0,11}$/.test(t) ? t : null
}

export type DraftCode = 'invalid-symbol' | 'invalid-side' | 'invalid-order-type' | 'invalid-quantity' | 'invalid-price' | 'no-reference-price' | 'no-fx' | 'over-order-limit' | 'over-daily-limit'
export interface DraftContext {
  currency: Currency; lastPrice: number; upperLimitPrice?: number | null; usdKrw?: number | null
  limits: Limits; usedTodayKrw: number
  /** 정정이면 true — 하루 누적은 보지 않는다 */
  excludeDaily?: boolean
}
export type DraftResult =
  | { ok: true; symbol: string; refPrice: number; amountNative: number; amountKrw: number }
  | { ok: false; code: DraftCode; message: string }
const won = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`

export function validateDraft(d: OrderDraft, c: DraftContext): DraftResult {
  const no = (code: DraftCode, message: string): DraftResult => ({ ok: false, code, message })
  const symbol = normalizeSymbol(d.symbol)
  if (!symbol) return no('invalid-symbol', '종목 코드를 확인해 주세요.')
  if (d.side !== 'BUY' && d.side !== 'SELL') return no('invalid-side', '매수/매도를 골라 주세요.')
  if (d.orderType !== 'LIMIT' && d.orderType !== 'MARKET') return no('invalid-order-type', '지정가/시장가를 골라 주세요.')
  if (typeof d.quantity !== 'number' || !Number.isInteger(d.quantity) || d.quantity <= 0) return no('invalid-quantity', '수량은 1 이상의 정수여야 합니다.')
  const hasPrice = d.price != null
  if (d.orderType === 'LIMIT') {
    if (typeof d.price !== 'number' || !Number.isFinite(d.price) || d.price <= 0) return no('invalid-price', '지정가 주문은 가격이 필요합니다.')
    if (c.currency === 'KRW' && !Number.isInteger(d.price)) return no('invalid-price', '국내 주식 가격은 원 단위 정수여야 합니다.')
  } else if (hasPrice) return no('invalid-price', '시장가 주문에는 가격을 넣지 않습니다.')
  if (!(c.lastPrice > 0)) return no('no-reference-price', '현재가를 받지 못해 금액을 잴 수 없습니다.')
  // 소수 계산 오차 제거(70000 × 1.1 = 77000.00000000001 → 올림하면 1원이 더 붙는다)
  const clean = (n: number) => Number(n.toFixed(6))
  let refPrice = d.orderType === 'LIMIT' ? (d.price as number) : clean(c.lastPrice * MARKET_BUFFER)
  if (d.orderType === 'MARKET' && c.currency === 'KRW') {
    refPrice = Math.ceil(refPrice)
    if (c.upperLimitPrice != null && c.upperLimitPrice > 0) refPrice = Math.min(refPrice, c.upperLimitPrice)
  }
  const amountNative = clean(refPrice * d.quantity)
  let amountKrw = amountNative
  if (c.currency === 'USD') {
    if (!(typeof c.usdKrw === 'number' && c.usdKrw > 0)) return no('no-fx', '환율을 받지 못해 원화 금액을 잴 수 없습니다.')
    amountKrw = clean(amountNative * c.usdKrw)
  }
  amountKrw = Math.ceil(amountKrw)
  if (amountKrw > c.limits.maxOrderKrw) return no('over-order-limit', `1회 상한 ${won(c.limits.maxOrderKrw)}을 넘습니다(이번 주문 ${won(amountKrw)}).`)
  if (!c.excludeDaily && c.usedTodayKrw + amountKrw > c.limits.maxDailyKrw) return no('over-daily-limit', `하루 상한 ${won(c.limits.maxDailyKrw)}을 넘습니다(오늘 ${won(c.usedTodayKrw)} + 이번 ${won(amountKrw)}).`)
  return { ok: true, symbol, refPrice, amountNative, amountKrw }
}

/** 토스 주문 생성 본문 — 숫자는 문자열. timeInForce(기본 DAY) · orderAmount · confirmHighValueOrder 는 보내지 않는다 */
export function tossOrderBody(d: OrderDraft, clientOrderId: string): Record<string, string> {
  const body: Record<string, string> = { clientOrderId, symbol: d.symbol, side: d.side, orderType: d.orderType, quantity: String(d.quantity) }
  if (d.orderType === 'LIMIT' && d.price != null) body.price = String(d.price)
  return body
}
