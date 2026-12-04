# 토스 주문 창구 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 선생님 본인 토스 계좌로, 이 PC 의 `/trade` 화면에서 국내 · 미국 주식을 지정가/시장가로 직접 주문 · 정정 · 취소한다(자동 주문 없음).

**Architecture:** 토스와 통신하는 곳은 `lib/toss/client.ts` 하나(토큰 1개 제약). 주문은 `guard`(순수 검증) → `orderFlow`(주문표 · 기록 · 전송)를 거치고, 라우트는 문(gate)만 세우는 얇은 껍데기다. 개인 계좌 데이터는 PC 파일(`.toss/`)에만 남기고 DB · app_cache · 학생 화면에 싣지 않는다.

**Tech Stack:** Next.js 15 App Router 라우트 핸들러 · TypeScript · 토스증권 Open API 1.2.32(REST) · Node `fs`(JSONL 기록) · 검증은 `scripts/verify-toss-trading.mjs`(실제 lib 컴파일 + 가짜 `fetch`).

**읽을 것:** `docs/toss-trading/plan.md`(설계) · `context-notes.md`(명세 실측 · 제약) · CLAUDE.md 절대 원칙.

**⛔ 실행자 금지:** 실제 토스 주문 · 정정 · 취소 주소(`POST /api/v1/orders*`)를 **어떤 검증에서도 호출하지 않는다.** 검증은 가짜 `fetch` 로만. 계좌 조회를 시험할 땐 값이 아니라 모양(키 · 개수)만 찍는다. 키 · 토큰 값 출력 금지.

**이 계획이 일부러 코드 전체를 싣지 않는 곳:** Task 8(화면)은 구조 · 상태 · 핵심 코드(길게 누르기)만 적는다 — 안전은 서버 문이 지키고 화면은 표시일 뿐이라서다. 나머지 Task 는 코드 전체.

---

## 파일 구조

| 파일 | 만들기/고치기 | 책임 |
|---|---|---|
| `src/lib/toss/guard.ts` | 만들기 | 순수 — 스위치 · 장소 · 상한 · 초안 검증 · 원화 환산 · 문 판정 |
| `src/lib/toss/client.ts` | 만들기 | 토스 통신 유일 창구 — 토큰 단일 비행 · 재발급 1회 · 오류 봉투 |
| `src/lib/toss/orderLog.ts` | 만들기 | `.toss/orders-YYYY-MM.jsonl` 기록 · 오늘 누적 |
| `src/lib/toss/tickets.ts` | 만들기 | 주문표 메모리 보관(60초) |
| `src/lib/toss/orderFlow.ts` | 만들기 | 미리보기 조립 · 주문표 전송 · 정정 · 취소(의존성 주입) |
| `src/lib/toss/gate.ts` | 만들기 | 라우트용 문(조회 · 주문) |
| `src/lib/tossQuote.ts` | 고치기 | 토큰을 `client.ts` 것으로 |
| `src/app/api/toss/status/route.ts` 외 7개 | 만들기 | 얇은 라우트 |
| `src/app/trade/page.tsx` · `src/app/components/trade/*.tsx` | 만들기 | 화면 |
| `src/middleware.ts` | 고치기 | `/trade` 를 로그인 필요 목록에 |
| `.gitignore` · `.vercelignore` | 고치기 | `.toss/` |
| `scripts/verify-toss-trading.mjs` · `scripts/nightly-audit.mjs` | 만들기 · 고치기 | 불변식 · 야간 등록 |
| `CLAUDE.md` · `docs/history/2026-12.md` · `docs/README.md` | 고치기 | 원칙 문구 · 환경변수 · 기록 |

---

### Task 1: 무시 목록 + guard (순수 검증)

**Files:**
- Modify: `.gitignore`, `.vercelignore`
- Create: `src/lib/toss/guard.ts`
- Create: `scripts/verify-toss-trading.mjs`

- [ ] **Step 1: `.toss/` 를 깃 · 배포에서 뺀다**

`.gitignore` 맨 끝에 추가:
```
# 토스 주문 기록(개인 계좌 — PC 에만 둔다)
.toss/
# 토스 주문 창구 불변식 임시 컴파일 산출물
.bt-toss/
.bt-toss.tsconfig.json
```
`.vercelignore` 맨 끝에 추가(`.bt-*` 는 이미 있다):
```
# 🔒 토스 주문 기록(개인 계좌) — 배포 번들에 싣지 않는다
.toss/
```

- [ ] **Step 2: 실패하는 검사부터 — `scripts/verify-toss-trading.mjs`**

```js
// 🔒 토스 주문 창구 불변식 — 다섯 문 · 상한 · 주문표 · 재전송 · 토큰 단일 비행을 실제 lib 로 검사(가짜 fetch · 실제 토스 호출 0)
import { execSync } from 'node:child_process'
import { existsSync, writeFileSync, rmSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import Module from 'node:module'

const ROOT = 'C:/Users/lindo/investment-school-portfolio'
const OUT = `${ROOT}/.bt-toss`
const LIBS = ['toss/guard', 'toss/client', 'toss/orderLog', 'toss/tickets', 'toss/orderFlow']
writeFileSync(`${ROOT}/.bt-toss.tsconfig.json`, JSON.stringify({
  extends: `${ROOT}/tsconfig.json`,
  compilerOptions: { outDir: OUT, module: 'commonjs', moduleResolution: 'node', noEmit: false, declaration: false, incremental: false, noEmitOnError: true, target: 'es2020', rootDir: `${ROOT}/src` },
  include: [`${ROOT}/next-env.d.ts`, ...LIBS.map(l => `${ROOT}/src/lib/${l}.ts`)],
}, null, 2))
rmSync(OUT, { recursive: true, force: true })
try { execSync(`npx tsc -p "${ROOT}/.bt-toss.tsconfig.json"`, { stdio: 'pipe' }) }
catch (e) { console.log(e.stdout?.toString() ?? ''); console.log(e.stderr?.toString() ?? ''); process.exit(1) }
for (const l of LIBS) if (!existsSync(`${OUT}/lib/${l}.js`)) { console.log(`❌ 컴파일 결과 없음: ${l}`); process.exit(1) }
const orig = Module._resolveFilename
Module._resolveFilename = function (r, ...a) { return orig.call(this, r.startsWith('@/') ? `${OUT}/${r.slice(2)}` : r, ...a) }
const require = Module.createRequire(import.meta.url)
const G = require(`${OUT}/lib/toss/guard.js`)

let fails = 0
const check = (name, ok, extra = '') => { console.log(`${ok ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) fails++ }

// ── 1. 스위치 · 장소 ──
check('스위치: 정확히 "true" 만 켜짐', G.tradingEnabled('true') === true && [undefined, '', 'TRUE', 'true ', '1', 'yes', 'false', 'false   # 주석'].every(v => G.tradingEnabled(v) === false))
check('장소: localhost · 127.0.0.1 · [::1] 만(포트 허용)', ['localhost', 'localhost:3000', '127.0.0.1:3000', '[::1]:3000', 'LOCALHOST:3000'].every(G.isLocalHost) && [null, undefined, '', 'investment-school-2026.vercel.app', 'localhost.evil.com', '192.168.0.5:3000', 'evil.com:3000'].every(h => !G.isLocalHost(h)))
check('장소: VERCEL 환경이면 host 가 localhost 여도 닫힘', G.isLocalRuntime({ VERCEL: '1' }, 'localhost:3000') === false && G.isLocalRuntime({}, 'localhost:3000') === true)
check('출처: 같은 PC 의 화면에서 온 요청만(없음 · 외부 · 형식 오류는 닫힘)', G.isLocalOrigin('http://localhost:3000') && G.isLocalOrigin('http://127.0.0.1:3000') && [null, undefined, '', 'null', 'https://evil.com', 'http://localhost.evil.com', 'not a url'].every(o => !G.isLocalOrigin(o)))

// ── 2. 문 판정(순서: 장소 → 사람 → 스위치) ──
const gate = (over = {}) => G.tradeGate({ env: { TOSS_TRADING_ENABLED: 'true' }, host: 'localhost:3000', origin: 'http://localhost:3000', ownerOk: true, ...over })
check('주문 문: 전부 맞으면 열림', gate().ok === true)
check('주문 문: 배포 환경 → not-local', gate({ env: { TOSS_TRADING_ENABLED: 'true', VERCEL: '1' } }).code === 'not-local')
check('주문 문: 외부 host → not-local', gate({ host: 'investment-school-2026.vercel.app' }).code === 'not-local')
check('주문 문: 외부 출처(다른 사이트가 보낸 요청) → not-local', gate({ origin: 'https://evil.com' }).code === 'not-local' && gate({ origin: null }).code === 'not-local')
check('주문 문: 소유자 아님 → not-owner', gate({ ownerOk: false }).code === 'not-owner')
check('주문 문: 스위치 꺼짐 → trading-disabled', gate({ env: {} }).code === 'trading-disabled' && gate({ env: { TOSS_TRADING_ENABLED: 'false   # 주석' } }).code === 'trading-disabled')
check('조회 문: 스위치가 꺼져도 장소 + 사람이면 열림 · 출처는 보지 않음(GET)', G.readGate({ env: {}, host: 'localhost:3000', ownerOk: true }).ok === true && G.readGate({ env: {}, host: 'x.vercel.app', ownerOk: true }).code === 'not-local' && G.readGate({ env: {}, host: 'localhost:3000', ownerOk: false }).code === 'not-owner')

// ── 3. 상한 ──
check('상한: 기본 1회 100만 · 하루 500만', JSON.stringify(G.readLimits({})) === JSON.stringify({ maxOrderKrw: 1_000_000, maxDailyKrw: 5_000_000 }))
check('상한: 환경변수로 바꿀 수 있고, 못 읽는 값은 기본으로(풀리지 않는다)', G.readLimits({ TOSS_MAX_ORDER_KRW: '300000', TOSS_MAX_DAILY_KRW: '900000' }).maxOrderKrw === 300000 && ['abc', '-5', '0', '', 'Infinity'].every(v => G.readLimits({ TOSS_MAX_ORDER_KRW: v }).maxOrderKrw === 1_000_000))

// ── 4. 주문 초안 검증 ──
const L = G.DEFAULT_LIMITS
const kr = { currency: 'KRW', lastPrice: 70000, upperLimitPrice: 91000, usdKrw: null, limits: L, usedTodayKrw: 0 }
const us = { currency: 'USD', lastPrice: 200, upperLimitPrice: null, usdKrw: 1400, limits: L, usedTodayKrw: 0 }
const v = (d, c) => G.validateDraft(d, c)
check('검증: 국내 지정가 10주 × 70,000 = 700,000원 통과', (r => r.ok && r.amountKrw === 700000 && r.refPrice === 70000)(v({ symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 10, price: 70000 }, kr)))
check('검증: 1회 상한 경계 — 딱 100만 통과 · 1원 넘으면 거부', v({ symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 1, price: 1000000 }, kr).ok && v({ symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 1, price: 1000001 }, kr).code === 'over-order-limit')
check('검증: 하루 상한 — 누적 450만 + 60만 = 거부 · + 50만 = 통과', v({ symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 6, price: 100000 }, { ...kr, usedTodayKrw: 4_500_000 }).code === 'over-daily-limit' && v({ symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 5, price: 100000 }, { ...kr, usedTodayKrw: 4_500_000 }).ok)
check('검증: 매도도 같은 상한을 센다', v({ symbol: '005930', side: 'SELL', orderType: 'LIMIT', quantity: 20, price: 70000 }, kr).code === 'over-order-limit')
check('검증: 정정(excludeDaily)은 하루 누적을 안 보지만 1회 상한은 본다', v({ symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 5, price: 100000 }, { ...kr, usedTodayKrw: 5_000_000, excludeDaily: true }).ok && v({ symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 11, price: 100000 }, { ...kr, excludeDaily: true }).code === 'over-order-limit')
check('검증: 시장가는 현재가 × 1.1 로 잰다(국내는 상한가가 더 낮으면 상한가)', (r => r.ok && r.refPrice === 77000 && r.amountKrw === 770000)(v({ symbol: '005930', side: 'BUY', orderType: 'MARKET', quantity: 10 }, kr)) && (r => r.ok && r.refPrice === 72000)(v({ symbol: '005930', side: 'BUY', orderType: 'MARKET', quantity: 1 }, { ...kr, upperLimitPrice: 72000 })))
check('검증: 미국 주식은 환율로 원화 환산 — 3주 × $200 × 1,400 = 840,000원', (r => r.ok && r.amountKrw === 840000 && r.amountNative === 600)(v({ symbol: 'AAPL', side: 'BUY', orderType: 'LIMIT', quantity: 3, price: 200 }, us)))
check('검증: 미국인데 환율이 없으면 거부(no-fx) · 현재가가 없으면 거부(no-reference-price)', v({ symbol: 'AAPL', side: 'BUY', orderType: 'LIMIT', quantity: 1, price: 200 }, { ...us, usdKrw: null }).code === 'no-fx' && v({ symbol: '005930', side: 'BUY', orderType: 'MARKET', quantity: 1 }, { ...kr, lastPrice: 0 }).code === 'no-reference-price')
check('검증: 수량은 양의 정수만', [0, -1, 1.5, NaN, Infinity, '3'].every(q => v({ symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: q, price: 70000 }, kr).code === 'invalid-quantity'))
check('검증: 지정가는 가격 필수(국내는 정수) · 시장가는 가격 금지', v({ symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 1 }, kr).code === 'invalid-price' && v({ symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 1, price: 70000.5 }, kr).code === 'invalid-price' && v({ symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 1, price: -1 }, kr).code === 'invalid-price' && v({ symbol: '005930', side: 'BUY', orderType: 'MARKET', quantity: 1, price: 70000 }, kr).code === 'invalid-price')
check('검증: 방향 · 호가 유형 · 심볼 형식', v({ symbol: '005930', side: 'HOLD', orderType: 'LIMIT', quantity: 1, price: 1 }, kr).code === 'invalid-side' && v({ symbol: '005930', side: 'BUY', orderType: 'STOP', quantity: 1, price: 1 }, kr).code === 'invalid-order-type' && v({ symbol: 'a b;', side: 'BUY', orderType: 'LIMIT', quantity: 1, price: 1 }, kr).code === 'invalid-symbol')
check('심볼 정리: 앞뒤 공백 · 소문자 → 대문자 · 허용 문자만', G.normalizeSymbol(' aapl ') === 'AAPL' && G.normalizeSymbol('brk.b') === 'BRK.B' && G.normalizeSymbol('005930') === '005930' && G.normalizeSymbol('0101n0') === '0101N0' && [null, '', 'a b', 'x'.repeat(13), '../x', 'A;B'].every(s => G.normalizeSymbol(s) === null))
check('토스로 보낼 본문: 지정가는 price 포함 · 시장가는 price 없음 · 숫자는 문자열 · 금지 항목 없음', JSON.stringify(G.tossOrderBody({ symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 10, price: 70000 }, 'cid-1')) === JSON.stringify({ clientOrderId: 'cid-1', symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: '10', price: '70000' }) && !('price' in G.tossOrderBody({ symbol: 'AAPL', side: 'SELL', orderType: 'MARKET', quantity: 2 }, 'cid-2')) && ['orderAmount', 'confirmHighValueOrder', 'timeInForce'].every(k => !(k in G.tossOrderBody({ symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 1, price: 1 }, 'c'))))

if (process.argv.includes('--guard-only')) { console.log(fails ? `❌ ${fails}건 실패` : '✅ guard 통과'); process.exit(fails ? 1 : 0) }
// (Task 2~5 가 여기 아래에 검사를 덧붙인다)

console.log(fails ? `❌ ${fails}건 실패 (토스 주문 창구)` : '✅ 전부 통과 (토스 주문 창구)')
process.exitCode = fails ? 1 : 0
```

- [ ] **Step 3: 돌려서 실패 확인**

Run: `node scripts/verify-toss-trading.mjs > .audit/toss-verify.log 2>&1; echo EXIT=$?`
Expected: `EXIT=1` — tsc 가 `src/lib/toss/guard.ts` 를 못 찾는다.

- [ ] **Step 4: `src/lib/toss/guard.ts` 구현**

```ts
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
  limits: Limits; usedTodayKrw: number; /** 정정이면 true — 하루 누적은 보지 않는다 */ excludeDaily?: boolean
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
```

- [ ] **Step 5: 통과 확인**

Run: `node scripts/verify-toss-trading.mjs --guard-only > .audit/toss-verify.log 2>&1; echo EXIT=$?`
Expected: `EXIT=0` · 로그 마지막 줄 `✅ guard 통과` · ❌ 0개. (`--guard-only` 없이 돌리면 아직 `client.ts` 등이 없어 컴파일 실패 — Task 2~5 뒤에 통과한다. 그때까지 `LIBS` 에는 만든 것만 둔다: 이 단계에선 `['toss/guard']`.)

- [ ] **Step 6: 커밋**

```bash
git add .gitignore .vercelignore src/lib/toss/guard.ts scripts/verify-toss-trading.mjs
git commit -m "토스 주문 창구 — 안전장치 순수 함수(스위치·장소·출처·상한·초안 검증) + 불변식 스크립트 · .toss 무시 등록"
```

---

### Task 2: client (토스 통신 유일 창구)

**Files:**
- Create: `src/lib/toss/client.ts`
- Modify: `src/lib/tossQuote.ts`
- Modify: `scripts/verify-toss-trading.mjs`(`LIBS` 에 `'toss/client'` · 검사 추가)

- [ ] **Step 1: 검사 추가** — `// (Task 2~5 가 여기 아래에 검사를 덧붙인다)` 줄 **아래**에:

```js
// ── 5. 토스 클라이언트(가짜 fetch) ──
const C = require(`${OUT}/lib/toss/client.js`)
const jres = (status, body, headers = {}) => ({ ok: status >= 200 && status < 300, status, headers: { get: (k) => headers[k.toLowerCase()] ?? null }, json: async () => body })
function fakeToss(handler) {
  const calls = []; let issued = 0; let valid = null
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url); const rec = { method: init.method ?? 'GET', path: u.pathname + u.search, headers: init.headers ?? {}, body: init.body }
    calls.push(rec)
    if (u.pathname === '/oauth2/token') { await new Promise(r => setTimeout(r, 5)); issued++; valid = `tok-${issued}`; return jres(200, { access_token: valid, expires_in: 86400 }) }
    const auth = rec.headers.Authorization
    if (auth !== `Bearer ${valid}`) return jres(401, { error: { requestId: 'r-401', code: 'token-revoked', message: '대체된 토큰' } })
    return handler(rec, u)
  }
  return { fetchImpl, calls, issuedCount: () => issued, revoke: () => { valid = 'someone-else' } }
}
{
  const f = fakeToss(() => jres(200, { result: [{ symbol: '005930', lastPrice: '70000', currency: 'KRW' }] }))
  const cl = C.createTossClient({ fetchImpl: f.fetchImpl, clientId: 'id', clientSecret: 'sec' })
  const rs = await Promise.all([1, 2, 3, 4, 5].map(() => cl.call({ path: '/api/v1/prices?symbols=005930' })))
  check('클라이언트: 동시에 5번 불러도 토큰은 한 번만 발급(단일 비행)', f.issuedCount() === 1 && rs.every(r => r.ok && r.result[0].lastPrice === '70000'))
  f.revoke()
  const again = await Promise.all([1, 2, 3].map(() => cl.call({ path: '/api/v1/prices?symbols=005930' })))
  check('클라이언트: 토큰이 무효가 되면 한 번만 다시 발급하고 재시도(서로 끊지 않는다)', f.issuedCount() === 2 && again.every(r => r.ok))
  const a = await cl.call({ method: 'POST', path: '/api/v1/orders', account: 7, body: { symbol: '005930' } })
  const last = f.calls.at(-1)
  check('클라이언트: 계좌 헤더 · JSON 본문 · no-store', a.ok && last.headers['X-Tossinvest-Account'] === '7' && last.headers['Content-Type'] === 'application/json' && last.body === '{"symbol":"005930"}')
}
{
  const f = fakeToss(() => jres(422, { error: { requestId: 'req-9', code: 'insufficient-buying-power', message: '주문 가능 금액이 부족합니다.' } }))
  const r = await C.createTossClient({ fetchImpl: f.fetchImpl, clientId: 'id', clientSecret: 'sec' }).call({ path: '/x' })
  check('클라이언트: 오류 봉투 → 코드 · 문구 · 요청 번호 그대로', !r.ok && r.status === 422 && r.code === 'insufficient-buying-power' && r.message === '주문 가능 금액이 부족합니다.' && r.requestId === 'req-9')
  const none = await C.createTossClient({ fetchImpl: f.fetchImpl, clientId: undefined, clientSecret: undefined }).call({ path: '/x' })
  check('클라이언트: 키가 없으면 토스를 부르지 않고 no-token', !none.ok && none.code === 'no-token' && none.status === 0)
  const boom = await C.createTossClient({ fetchImpl: async (url) => { if (String(url).endsWith('/oauth2/token')) return jres(200, { access_token: 't', expires_in: 60 }); throw new Error('ECONNRESET') }, clientId: 'i', clientSecret: 's' }).call({ path: '/x' })
  check('클라이언트: 연결 실패는 network-error(status 0) — 결과를 모른다는 뜻', !boom.ok && boom.code === 'network-error' && boom.status === 0)
  const always401 = await C.createTossClient({ fetchImpl: async (url) => String(url).endsWith('/oauth2/token') ? jres(200, { access_token: 't', expires_in: 60 }) : jres(401, { error: { requestId: 'q', code: 'token-revoked', message: 'm' } }), clientId: 'i', clientSecret: 's' }).call({ path: '/x' })
  check('클라이언트: 재발급해도 401 이면 두 번에서 멈춘다(무한 재시도 없음)', !always401.ok && always401.status === 401)
}
```

- [ ] **Step 2: 실패 확인** — `LIBS` 를 `['toss/guard', 'toss/client']` 로 바꾸고

Run: `node scripts/verify-toss-trading.mjs > .audit/toss-verify.log 2>&1; echo EXIT=$?`
Expected: `EXIT=1`(client.ts 없음).

- [ ] **Step 3: `src/lib/toss/client.ts` 구현**

```ts
// 토스 Open API 와 통신하는 유일한 곳 — 토큰 단일 비행 · 무효 토큰 1회 재발급 · 계좌 헤더 · 오류 봉투 파싱(서버 전용 · fetch 주입 가능)
//   ⚠️ 토스는 유효 토큰이 클라이언트당 1개다(새로 발급하면 직전 토큰 즉시 무효). 토큰을 쥐는 곳을 이 파일 하나로 둔다.

export const TOSS_BASE = 'https://openapi.tossinvest.com'
export type TossOk<T> = { ok: true; status: number; result: T }
export type TossErr = { ok: false; status: number; code: string; message: string; requestId: string | null }
export type TossRes<T> = TossOk<T> | TossErr
export interface TossCall { method?: 'GET' | 'POST'; path: string; account?: number | string | null; body?: unknown }
type FetchLike = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; cache?: 'no-store' }) => Promise<{ ok: boolean; status: number; headers: { get(k: string): string | null }; json(): Promise<unknown> }>
export interface TossClientDeps { fetchImpl: FetchLike; clientId: string | undefined; clientSecret: string | undefined; now?: () => number; base?: string }
export interface TossClient { call<T>(c: TossCall): Promise<TossRes<T>>; token(): Promise<string | null> }

const REAUTH = new Set(['token-revoked', 'expired-token', 'invalid-token'])

export function createTossClient(deps: TossClientDeps): TossClient {
  const base = deps.base ?? TOSS_BASE
  const now = deps.now ?? Date.now
  let cur: { value: string; exp: number } | null = null
  let issuing: Promise<string | null> | null = null

  async function issue(): Promise<string | null> {
    if (!deps.clientId || !deps.clientSecret) return null
    try {
      const res = await deps.fetchImpl(`${base}/oauth2/token`, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, cache: 'no-store',
        body: new URLSearchParams({ grant_type: 'client_credentials', client_id: deps.clientId, client_secret: deps.clientSecret }).toString(),
      })
      if (!res.ok) return null
      const j = (await res.json()) as { access_token?: unknown; expires_in?: unknown }
      if (typeof j?.access_token !== 'string' || !j.access_token) return null
      cur = { value: j.access_token, exp: now() + (typeof j.expires_in === 'number' ? j.expires_in : 86400) * 1000 }
      return cur.value
    } catch { return null }
  }
  /** 한 번에 하나만 발급한다 — 동시에 둘이 발급하면 서로의 토큰을 끊는다 */
  function fresh(): Promise<string | null> {
    if (!issuing) issuing = issue().finally(() => { issuing = null })
    return issuing
  }
  function token(): Promise<string | null> {
    if (cur && cur.exp > now() + 5 * 60_000) return Promise.resolve(cur.value)
    return fresh()
  }
  /** 실패한 토큰과 지금 토큰이 다르면 누가 이미 갈아 끼운 것 — 다시 발급하지 않는다 */
  function replace(failed: string): Promise<string | null> {
    if (cur && cur.value !== failed) return Promise.resolve(cur.value)
    cur = null
    return fresh()
  }

  async function call<T>(c: TossCall): Promise<TossRes<T>> {
    let t = await token()
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!t) return { ok: false, status: 0, code: 'no-token', message: '토스 토큰을 받지 못했습니다(키 설정 · 허용 IP 확인).', requestId: null }
      const headers: Record<string, string> = { Authorization: `Bearer ${t}` }
      if (c.account != null) headers['X-Tossinvest-Account'] = String(c.account)
      if (c.body !== undefined) headers['Content-Type'] = 'application/json'
      let res: Awaited<ReturnType<FetchLike>>
      try { res = await deps.fetchImpl(base + c.path, { method: c.method ?? 'GET', headers, body: c.body !== undefined ? JSON.stringify(c.body) : undefined, cache: 'no-store' }) }
      catch { return { ok: false, status: 0, code: 'network-error', message: '토스에 연결하지 못했습니다.', requestId: null } }
      const j = (await res.json().catch(() => null)) as { result?: unknown; error?: { requestId?: unknown; code?: unknown; message?: unknown } } | null
      if (res.ok && j && 'result' in j) return { ok: true, status: res.status, result: j.result as T }
      const e = j?.error
      const code = typeof e?.code === 'string' && e.code ? e.code : `http-${res.status}`
      const err: TossErr = { ok: false, status: res.status, code, message: typeof e?.message === 'string' && e.message ? e.message : code, requestId: typeof e?.requestId === 'string' ? e.requestId : res.headers.get('x-request-id') }
      if (res.status === 401 && REAUTH.has(code) && attempt === 0) { t = await replace(t); continue }
      return err
    }
    return { ok: false, status: 401, code: 'token-revoked', message: '토스 토큰이 계속 거부됩니다.', requestId: null }
  }
  return { call, token }
}

// 개발 서버의 코드 새로고침에도 토큰 하나를 유지하려고 전역에 둔다
const holder = globalThis as unknown as { __tossClient?: TossClient }
export function tossClient(): TossClient {
  return (holder.__tossClient ??= createTossClient({ fetchImpl: (url, init) => fetch(url, init), clientId: process.env.TOSS_API_KEY, clientSecret: process.env.TOSS_SECRET_KEY }))
}
```

- [ ] **Step 4: `src/lib/tossQuote.ts` 가 같은 토큰을 쓰게** — `tokenCache` 변수와 `getToken` 함수 전체(9~39줄)를 지우고 아래로 바꾼다. `getTossKrPrice` 안의 `const token = await getToken()` 은 그대로 동작한다.

```ts
import { tossClient } from '@/lib/toss/client'

// 토큰은 lib/toss/client 가 유일하게 쥔다(토스는 유효 토큰이 1개 — 따로 발급하면 서로를 끊는다)
const getToken = () => tossClient().token()
```
(`const BASE = …` 줄과 머리 주석은 남긴다.)

- [ ] **Step 5: 통과 확인**

Run: `node scripts/verify-toss-trading.mjs > .audit/toss-verify.log 2>&1; echo EXIT=$?` → `EXIT=0`
Run: `npm run check > .audit/toss-check.log 2>&1; echo EXIT=$?` → `EXIT=0`

- [ ] **Step 6: 커밋**

```bash
git add src/lib/toss/client.ts src/lib/tossQuote.ts scripts/verify-toss-trading.mjs
git commit -m "토스 주문 창구 — 통신 창구 일원화(토큰 단일 비행·무효 토큰 1회 재발급·오류 봉투) · tossQuote 토큰을 같은 창구로"
```

---

### Task 3: orderLog (PC 파일 기록 · 오늘 누적)

**Files:**
- Create: `src/lib/toss/orderLog.ts`
- Modify: `scripts/verify-toss-trading.mjs`(`LIBS` 에 `'toss/orderLog'` · 검사 추가)

- [ ] **Step 1: 검사 추가**(파일 끝의 결과 출력 줄 **위**에)

```js
// ── 6. 주문 기록 ──
const OL = require(`${OUT}/lib/toss/orderLog.js`)
{
  const dir = mkdtempSync(path.join(tmpdir(), 'toss-log-'))
  const e = (over) => ({ at: '2026-12-04T10:00:00.000Z', dateKst: '2026-12-04', kind: 'create', outcome: 'accepted', clientOrderId: 'c1', orderId: 'o1', symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 1, price: 70000, currency: 'KRW', amountKrw: 70000, tossStatus: 200, tossCode: null, requestId: null, ...over })
  check('기록: KST 날짜 — UTC 15:00 은 다음 날', OL.kstDate(new Date('2026-12-04T14:59:59Z')) === '2026-12-04' && OL.kstDate(new Date('2026-12-04T15:00:00Z')) === '2026-12-05')
  OL.appendLog(e({ outcome: 'unknown', orderId: null }), dir); OL.appendLog(e({}), dir)                                  // c1: 보내기 전 unknown → accepted
  OL.appendLog(e({ clientOrderId: 'c2', outcome: 'unknown', orderId: null, amountKrw: 300000 }), dir)                    // c2: 결과 모름(연결 끊김)
  OL.appendLog(e({ clientOrderId: 'c3', outcome: 'unknown', orderId: null, amountKrw: 500000 }), dir); OL.appendLog(e({ clientOrderId: 'c3', outcome: 'rejected', orderId: null, amountKrw: 500000, tossStatus: 422, tossCode: 'insufficient-buying-power' }), dir)
  OL.appendLog(e({ kind: 'modify', clientOrderId: null, amountKrw: 0 }), dir); OL.appendLog(e({ kind: 'cancel', clientOrderId: null, amountKrw: 0 }), dir)
  OL.appendLog(e({ dateKst: '2026-12-03', clientOrderId: 'c0', amountKrw: 999999 }), dir)                                // 어제 것
  const day = OL.readDay('2026-12-04', dir)
  check('기록: 한 줄씩 쌓이고 그날 것만 읽힌다', day.length === 7 && readdirSync(dir).join() === 'orders-2026-12.jsonl')
  check('기록: 오늘 누적 — 접수(7만) + 결과 모름(30만)은 세고, 확정 거부(50만) · 정정 · 취소 · 어제 것은 안 센다', OL.sumUsedKrw(day) === 370000)
  check('기록: 같은 주문표를 다시 보내도 한 번만 센다 · 특정 주문표를 빼고도 셀 수 있다', OL.sumUsedKrw([...day, e({ outcome: 'unknown', orderId: null }), e({})]) === 370000 && OL.sumUsedKrw(day, 'c2') === 70000)
  check('기록: 파일이 없으면 빈 목록(0원)', OL.readDay('2027-01-01', dir).length === 0 && OL.sumUsedKrw([]) === 0)
  check('기록: 계좌번호 · 토큰 같은 항목을 싣지 않는다', !/accountNo|access_token|Authorization|secret/i.test(readFileSync(path.join(dir, 'orders-2026-12.jsonl'), 'utf8')))
  rmSync(dir, { recursive: true, force: true })
}
```

- [ ] **Step 2: 실패 확인** — `LIBS` 에 `'toss/orderLog'` 추가 후 Run: `node scripts/verify-toss-trading.mjs > .audit/toss-verify.log 2>&1; echo EXIT=$?` → `EXIT=1`

- [ ] **Step 3: `src/lib/toss/orderLog.ts` 구현**

```ts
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
```

- [ ] **Step 4: 통과 확인** — Run: `node scripts/verify-toss-trading.mjs > .audit/toss-verify.log 2>&1; echo EXIT=$?` → `EXIT=0`

- [ ] **Step 5: 커밋**

```bash
git add src/lib/toss/orderLog.ts scripts/verify-toss-trading.mjs
git commit -m "토스 주문 창구 — 주문 기록(PC 파일 한 줄씩)·오늘 누적(접수·결과 모름은 세고 확정 거부는 안 셈)"
```

---

### Task 4: tickets (주문표)

**Files:**
- Create: `src/lib/toss/tickets.ts`
- Modify: `scripts/verify-toss-trading.mjs`(`LIBS` 에 `'toss/tickets'` · 검사 추가)

- [ ] **Step 1: 검사 추가**(결과 출력 줄 위)

```js
// ── 7. 주문표 ──
const TK2 = require(`${OUT}/lib/toss/tickets.js`)
{
  let t = 1_000_000; const store = TK2.createTicketStore(() => t)
  const mk = () => store.put({ account: 7, symbol: '005930', name: '삼성전자', currency: 'KRW', draft: { symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 1, price: 70000 }, body: { clientOrderId: 'x' }, amountKrw: 70000 })
  const a = mk(), b = mk()
  check('주문표: 번호 · 주문 번호가 표마다 다르고 토스 규격(36자 이하 영숫자 · - · _)', a.id !== b.id && a.clientOrderId !== b.clientOrderId && /^[A-Za-z0-9_-]{8,36}$/.test(a.clientOrderId) && a.body.clientOrderId === a.clientOrderId)
  check('주문표: 60초 안에는 같은 표가 같은 주문 번호로 다시 나온다(재전송 = 중복 아님)', store.get(a.id).ok && store.get(a.id).ticket.clientOrderId === a.clientOrderId)
  store.finish(a.id)
  check('주문표: 끝난 표는 다시 못 쓴다', store.get(a.id).code === 'ticket-used')
  t += 60_001
  check('주문표: 60초가 지나면 만료 · 없는 번호는 not-found', store.get(b.id).code === 'ticket-expired' && store.get('nope').code === 'ticket-not-found')
}
```

- [ ] **Step 2: 실패 확인** — `LIBS` 에 `'toss/tickets'` 추가 후 같은 명령 → `EXIT=1`

- [ ] **Step 3: `src/lib/toss/tickets.ts` 구현**

```ts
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
```

- [ ] **Step 4: 통과 확인** — 같은 명령 → `EXIT=0`

- [ ] **Step 5: 커밋**

```bash
git add src/lib/toss/tickets.ts scripts/verify-toss-trading.mjs
git commit -m "토스 주문 창구 — 주문표(미리보기 내용 60초 보관·표 번호로만 보내기·끝난 표 재사용 불가)"
```

---

### Task 5: orderFlow (미리보기 · 보내기 · 정정 · 취소)

**Files:**
- Create: `src/lib/toss/orderFlow.ts`
- Modify: `scripts/verify-toss-trading.mjs`(`LIBS` 에 `'toss/orderFlow'` · 검사 추가)

- [ ] **Step 1: 검사 추가**(결과 출력 줄 위)

```js
// ── 8. 주문 흐름(가짜 토스) ──
const OF = require(`${OUT}/lib/toss/orderFlow.js`)
function world(over = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'toss-flow-'))
  const state = { orders: new Map(), seen: new Map(), posts: 0, buyingPower: '5000000', sellable: '100', fail: null, ...over }
  const f = fakeToss((rec, u) => {
    const p = u.pathname
    if (p === '/api/v1/accounts') return jres(200, { result: [{ accountNo: '12345678901', accountSeq: 7, accountType: 'BROKERAGE' }] })
    if (p === '/api/v1/stocks') { const s = u.searchParams.get('symbols'); return jres(200, { result: [{ symbol: s, name: s === 'AAPL' ? '애플' : '삼성전자', market: s === 'AAPL' ? 'NASDAQ' : 'KOSPI', status: 'ACTIVE', currency: s === 'AAPL' ? 'USD' : 'KRW', koreanMarketDetail: s === 'AAPL' ? null : { krxTradingSuspended: false, nxtTradingSuspended: false } }] }) }
    if (p === '/api/v1/prices') { const s = u.searchParams.get('symbols'); return jres(200, { result: [{ symbol: s, timestamp: 't', lastPrice: s === 'AAPL' ? '200' : '70000', currency: s === 'AAPL' ? 'USD' : 'KRW' }] }) }
    if (p === '/api/v1/price-limits') return jres(200, { result: { timestamp: 't', upperLimitPrice: u.searchParams.get('symbol') === 'AAPL' ? null : '91000', lowerLimitPrice: u.searchParams.get('symbol') === 'AAPL' ? null : '49000', currency: 'KRW' } })
    if (p === '/api/v1/exchange-rate') return jres(200, { result: { baseCurrency: 'USD', quoteCurrency: 'KRW', rate: '1400', midRate: '1395' } })
    if (p === '/api/v1/buying-power') return jres(200, { result: { currency: u.searchParams.get('currency'), cashBuyingPower: state.buyingPower } })
    if (p === '/api/v1/sellable-quantity') return jres(200, { result: { sellableQuantity: state.sellable } })
    if (p === '/api/v1/commissions') return jres(200, { result: [{ marketCountry: 'KR', commissionRate: '0.00015' }, { marketCountry: 'US', commissionRate: '0.001' }] })
    if (p === '/api/v1/orders' && rec.method === 'POST') {
      state.posts++
      if (state.fail === 'network') throw new Error('ECONNRESET')
      if (state.fail) return jres(state.fail.status, { error: { requestId: 'rq', code: state.fail.code, message: state.fail.message ?? state.fail.code } })
      const b = JSON.parse(rec.body)
      if (state.seen.has(b.clientOrderId)) return jres(200, { result: { orderId: state.seen.get(b.clientOrderId), clientOrderId: b.clientOrderId } })   // 멱등: 같은 키 = 같은 주문
      const orderId = `ord-${state.orders.size + 1}`; state.orders.set(orderId, b); state.seen.set(b.clientOrderId, orderId)
      return jres(200, { result: { orderId, clientOrderId: b.clientOrderId } })
    }
    const m = p.match(/^\/api\/v1\/orders\/([^/]+)(\/cancel|\/modify)?$/)
    if (m && !m[2]) return jres(200, { result: { orderId: m[1], symbol: '005930', side: 'BUY', orderType: 'LIMIT', status: 'PENDING', price: '70000', quantity: '10', currency: 'KRW' } })
    if (m && m[2]) return jres(200, { result: { orderId: `${m[1]}-new` } })
    return jres(404, { error: { requestId: 'x', code: 'not-found', message: p } })
  })
  let t = Date.parse('2026-12-04T01:00:00Z')
  const deps = { client: C.createTossClient({ fetchImpl: f.fetchImpl, clientId: 'i', clientSecret: 's' }), tickets: TK2.createTicketStore(() => t), limits: G.DEFAULT_LIMITS, logRoot: dir, now: () => new Date(t) }
  return { deps, state, f, dir, tick: (ms) => { t += ms }, orderPosts: () => f.calls.filter(c => c.method === 'POST' && /^\/api\/v1\/orders/.test(c.path)).length }
}
{
  const w = world()
  const pv = await OF.previewOrder(w.deps, { symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 10, price: 70000 })
  check('미리보기: 요약(종목 · 금액 · 수수료 · 매수 가능 · 남은 상한) + 주문표 — 토스 주문 호출은 0회', pv.ok && pv.summary.name === '삼성전자' && pv.summary.amountKrw === 700000 && pv.summary.commissionEst === 105 && pv.summary.buyingPower === 5000000 && pv.summary.remainingDailyKrw === 4300000 && typeof pv.summary.ticketId === 'string' && w.orderPosts() === 0)
  check('미리보기 응답에 계좌번호가 없다', !JSON.stringify(pv).includes('12345678901'))
  const sent = await OF.sendTicket(w.deps, pv.summary.ticketId)
  check('보내기: 주문표 그대로 한 번 나가고 접수', sent.ok && sent.orderId === 'ord-1' && w.orderPosts() === 1 && w.state.orders.get('ord-1').quantity === '10' && w.state.orders.get('ord-1').price === '70000' && w.f.calls.find(c => c.method === 'POST' && c.path === '/api/v1/orders').headers['X-Tossinvest-Account'] === '7')
  const again = await OF.sendTicket(w.deps, pv.summary.ticketId)
  check('보내기: 끝난 주문표로 다시 보내면 토스를 부르지 않는다', !again.ok && again.code === 'ticket-used' && w.orderPosts() === 1)
  const day = OL.readDay('2026-12-04', w.dir)
  check('기록: 보내기 전 한 줄(unknown) + 결과 한 줄(accepted) · 누적 70만', day.length === 2 && day[0].outcome === 'unknown' && day[1].outcome === 'accepted' && day[1].orderId === 'ord-1' && OL.sumUsedKrw(day) === 700000)
  rmSync(w.dir, { recursive: true, force: true })
}
{
  const w = world(); w.state.fail = 'network'
  const pv = await OF.previewOrder(w.deps, { symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 1, price: 70000 })
  const r1 = await OF.sendTicket(w.deps, pv.summary.ticketId)
  check('연결이 끊기면 결과 모름(retryable) — 누적에는 센다', !r1.ok && r1.retryable === true && OL.sumUsedKrw(OL.readDay('2026-12-04', w.dir)) === 70000)
  w.state.fail = null
  const r2 = await OF.sendTicket(w.deps, pv.summary.ticketId)
  const bodies = w.f.calls.filter(c => c.method === 'POST' && c.path === '/api/v1/orders').map(c => JSON.parse(c.body).clientOrderId)
  check('같은 주문표로 다시 보내면 같은 주문 번호(토스가 한 번만 처리) · 누적은 한 번만', r2.ok && bodies.length === 2 && bodies[0] === bodies[1] && w.state.orders.size === 1 && OL.sumUsedKrw(OL.readDay('2026-12-04', w.dir)) === 70000)
  rmSync(w.dir, { recursive: true, force: true })
}
{
  const w = world(); w.state.fail = { status: 422, code: 'insufficient-buying-power', message: '주문 가능 금액이 부족합니다.' }
  const pv = await OF.previewOrder(w.deps, { symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 1, price: 70000 })
  const r = await OF.sendTicket(w.deps, pv.summary.ticketId)
  check('토스가 확정 거부하면 문구 그대로 · 재전송 불가 · 누적 0', !r.ok && r.code === 'insufficient-buying-power' && r.message === '주문 가능 금액이 부족합니다.' && r.retryable === false && OL.sumUsedKrw(OL.readDay('2026-12-04', w.dir)) === 0 && (await OF.sendTicket(w.deps, pv.summary.ticketId)).code === 'ticket-used')
  w.state.fail = { status: 409, code: 'request-in-progress' }
  const pv2 = await OF.previewOrder(w.deps, { symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 1, price: 70000 })
  const r3 = await OF.sendTicket(w.deps, pv2.summary.ticketId)
  check('처리 중(409) · 5xx 는 결과 모름으로 둔다', !r3.ok && r3.retryable === true)
  rmSync(w.dir, { recursive: true, force: true })
}
{
  const w = world()
  const over = await OF.previewOrder(w.deps, { symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 15, price: 70000 })
  check('미리보기: 1회 상한을 넘으면 주문표를 만들지 않는다', !over.ok && over.code === 'over-order-limit')
  const sellTooMany = await OF.previewOrder({ ...w.deps }, { symbol: '005930', side: 'SELL', orderType: 'LIMIT', quantity: 101, price: 7000 })
  check('미리보기: 판매 가능 수량보다 많이 팔 수 없다', !sellTooMany.ok && sellTooMany.code === 'over-sellable')
  const us = await OF.previewOrder(w.deps, { symbol: 'aapl', side: 'BUY', orderType: 'MARKET', quantity: 2 })
  check('미리보기: 미국 시장가 — $200 × 1.1 × 2 × 1,400 = 616,000원 · 매수 가능은 달러', us.ok && us.summary.symbol === 'AAPL' && us.summary.currency === 'USD' && us.summary.amountKrw === 616000 && us.summary.usdKrw === 1400)
  // 하루 상한: 5번 × 90만 = 450만 접수 뒤 60만은 거부
  for (let i = 0; i < 5; i++) { const p = await OF.previewOrder(w.deps, { symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 9, price: 100000 }); await OF.sendTicket(w.deps, p.summary.ticketId) }
  const sixth = await OF.previewOrder(w.deps, { symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 6, price: 100000 })
  check('하루 상한: 450만 접수 뒤 60만 주문은 미리보기에서 거부', !sixth.ok && sixth.code === 'over-daily-limit' && w.state.orders.size === 5)
  // 미리보기 두 장을 받아 둔 뒤 연달아 보내 상한을 넘기려는 경우 — 보내기 직전에 다시 잰다
  const w2 = world()
  for (let i = 0; i < 4; i++) { const p = await OF.previewOrder(w2.deps, { symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 10, price: 100000 }); await OF.sendTicket(w2.deps, p.summary.ticketId) }
  const pa = await OF.previewOrder(w2.deps, { symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 6, price: 100000 })
  const pb = await OF.previewOrder(w2.deps, { symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 6, price: 100000 })
  const sa = await OF.sendTicket(w2.deps, pa.summary.ticketId), sb = await OF.sendTicket(w2.deps, pb.summary.ticketId)
  check('하루 상한: 주문표 두 장을 미리 받아도 보내기 직전에 다시 재서 두 번째를 막는다', sa.ok && !sb.ok && sb.code === 'over-daily-limit' && w2.state.orders.size === 5)
  const pe = await OF.previewOrder(w2.deps, { symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 1, price: 70000 }); w2.tick(60_001)
  check('주문표가 만료되면 보내지 않는다', (await OF.sendTicket(w2.deps, pe.summary.ticketId)).code === 'ticket-expired' && w2.state.orders.size === 5)
  rmSync(w.dir, { recursive: true, force: true }); rmSync(w2.dir, { recursive: true, force: true })
}
{
  const w = world()
  const c = await OF.cancelOrder(w.deps, 'ord-9')
  check('취소: 토스 취소 주소 한 번 · 기록 두 줄(전 · 후) · 누적 불변', c.ok && c.orderId === 'ord-9-new' && w.f.calls.some(x => x.method === 'POST' && x.path === '/api/v1/orders/ord-9/cancel') && OL.readDay('2026-12-04', w.dir).filter(e => e.kind === 'cancel').length === 2 && OL.sumUsedKrw(OL.readDay('2026-12-04', w.dir)) === 0)
  const m = await OF.modifyOrder(w.deps, 'ord-9', { orderType: 'LIMIT', quantity: 10, price: 69000 })
  const mb = JSON.parse(w.f.calls.find(x => x.path === '/api/v1/orders/ord-9/modify').body)
  check('정정: 국내는 수량 + 가격 · 문자열 · 하루 누적에 안 더한다', m.ok && mb.orderType === 'LIMIT' && mb.quantity === '10' && mb.price === '69000' && OL.sumUsedKrw(OL.readDay('2026-12-04', w.dir)) === 0)
  const big = await OF.modifyOrder(w.deps, 'ord-9', { orderType: 'LIMIT', quantity: 20, price: 70000 })
  check('정정: 바뀐 금액이 1회 상한을 넘으면 토스로 보내지 않는다', !big.ok && big.code === 'over-order-limit' && w.f.calls.filter(x => x.path === '/api/v1/orders/ord-9/modify').length === 1)
  check('주문 번호 형식이 이상하면 토스를 부르지 않는다', (await OF.cancelOrder(w.deps, '../x')).code === 'invalid-order-id' && (await OF.modifyOrder(w.deps, 'a b', { orderType: 'LIMIT', quantity: 1, price: 1 })).code === 'invalid-order-id')
  rmSync(w.dir, { recursive: true, force: true })
}
{
  const w = world(); const bad = { ...w.deps, logRoot: path.join(w.dir, 'file.txt', 'sub') }; writeFileSync(path.join(w.dir, 'file.txt'), 'x')
  const pv = await OF.previewOrder(bad, { symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 1, price: 70000 })
  const r = await OF.sendTicket(bad, pv.summary.ticketId)
  check('기록을 못 쓰면 주문을 보내지 않는다(log-unavailable)', !r.ok && r.code === 'log-unavailable' && w.orderPosts() === 0)
  rmSync(w.dir, { recursive: true, force: true })
}

// ── 9. 라우트 소스 불변식 — 토스 라우트는 전부 문을 지난다 ──
{
  const walk = (d, out = []) => { for (const n of readdirSync(d)) { const p = path.join(d, n); if (statSync(p).isDirectory()) walk(p, out); else if (n === 'route.ts') out.push(p) } return out }
  const dir = `${ROOT}/src/app/api/toss`
  const routes = existsSync(dir) ? walk(dir) : []
  for (const r of routes) {
    const src = readFileSync(r, 'utf8'), id = path.relative(dir, path.dirname(r)).replace(/\\/g, '/') || '.'
    const hasPost = /export async function POST/.test(src), hasGet = /export async function GET/.test(src)
    check(`라우트 ${id}: POST 는 주문 문(assertTossTrade)을 지난다`, !hasPost || /assertTossTrade\(/.test(src))
    check(`라우트 ${id}: GET 은 조회 문(assertTossRead)을 지난다`, !hasGet || /assertTossRead\(/.test(src) || id === 'status')
    check(`라우트 ${id}: force-dynamic · app_cache/Supabase 에 쓰지 않는다`, /export const dynamic = 'force-dynamic'/.test(src) && !/setCache\(|from\('app_cache'\)|\.insert\(|\.upsert\(/.test(src))
  }
  check('라우트: 토스 라우트가 7개 있다(status · quote · account · orders · orders/preview · orders/[id]/cancel · orders/[id]/modify)', routes.length === 7 || process.argv.includes('--no-routes'), `${routes.length}개`)
  const others = walk(`${ROOT}/src/app/api`).filter(p => !p.replace(/\\/g, '/').includes('/api/toss/'))
  check('토스 주문 주소를 부르는 곳은 lib/toss/orderFlow 뿐(다른 라우트 · 크론에 없다)', others.every(p => !/toss\/orderFlow|sendTicket\(|\/api\/v1\/orders/.test(readFileSync(p, 'utf8'))))
}
```
(Task 6·7 로 라우트를 만들기 전에는 `--no-routes` 로 돌린다.)

- [ ] **Step 2: 실패 확인** — `LIBS` 에 `'toss/orderFlow'` 추가 후 Run: `node scripts/verify-toss-trading.mjs --no-routes > .audit/toss-verify.log 2>&1; echo EXIT=$?` → `EXIT=1`

- [ ] **Step 3: `src/lib/toss/orderFlow.ts` 구현**

```ts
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
  if (c && deps.now().getTime() - c.at < 10 * 60_000) return { ok: true, seq: c.seq, last4: c.last4 }
  const r = await deps.client.call<{ accountNo: string; accountSeq: number; accountType: string }[]>({ path: '/api/v1/accounts' })
  if (!r.ok) return tossFail(r)
  const a = r.result.find(x => x.accountType === 'BROKERAGE')
  if (!a) return { ok: false, code: 'no-brokerage-account', message: '종합매매 계좌를 찾지 못했습니다.' }
  acct.__tossAcct = { seq: a.accountSeq, last4: String(a.accountNo).slice(-4), at: deps.now().getTime() }
  return { ok: true, seq: a.accountSeq, last4: acct.__tossAcct.last4 }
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
/** 결과를 모르는 응답 — 연결 실패(0) · 5xx · 처리 중(409 request-in-progress) · 속도 제한(429) */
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
  const r = await logged<{ orderId: string }>(deps, 'cancel', { symbol: '-', orderId }, () => deps.client.call({ method: 'POST', path: `/api/v1/orders/${orderId}/cancel`, account: account.seq, body: {} }))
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
  const r = await logged<{ orderId: string }>(deps, 'modify', { symbol: v.symbol, orderId, side: draft.side, orderType: draft.orderType, quantity: draft.quantity, price: draft.price ?? null, currency: v.currency }, () => deps.client.call({ method: 'POST', path: `/api/v1/orders/${orderId}/modify`, account: account.seq, body }))
  return r.ok ? { ok: true, orderId: r.result.orderId } : r
}
```
⚠️ 검사에서 계좌 기억(`__tossAcct`)이 world 사이에 남는다 — 전부 `accountSeq: 7` 이라 무해하다. `tickets.put` 은 `body.clientOrderId` 를 자기가 만든 번호로 덮어쓴다(Task 4) — 그래서 `tossOrderBody(draft, '')` 로 빈 값을 넘긴다.

- [ ] **Step 4: 통과 확인** — Run: `node scripts/verify-toss-trading.mjs --no-routes > .audit/toss-verify.log 2>&1; echo EXIT=$?` → `EXIT=0`. `npm run check` → `EXIT=0`.

- [ ] **Step 5: 커밋**

```bash
git add src/lib/toss/orderFlow.ts scripts/verify-toss-trading.mjs
git commit -m "토스 주문 창구 — 주문 흐름(미리보기 주문표·보내기 직전 상한 재확인·기록 먼저·결과 모름은 같은 번호로 재전송·정정·취소)"
```

---

### Task 6: gate + 조회 라우트 (status · quote · account · orders GET)

**Files:**
- Create: `src/lib/toss/gate.ts`
- Create: `src/app/api/toss/status/route.ts`, `quote/route.ts`, `account/route.ts`, `orders/route.ts`(GET 만 — POST 는 Task 7)

- [ ] **Step 1: `src/lib/toss/gate.ts`**

```ts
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
```

- [ ] **Step 2: `src/app/api/toss/status/route.ts`**

```ts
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
```

- [ ] **Step 3: `src/app/api/toss/quote/route.ts`**

```ts
// 토스 시세 — 종목 이름 · 현재가 · 호가 5단 · 상/하한가(선생님 PC 전용 · 토스 데이터는 본인만 본다)
import { NextResponse } from 'next/server'
import { assertTossRead, gateResponse, flowDeps, flowError, NO_STORE } from '@/lib/toss/gate'
import { stockView } from '@/lib/toss/orderFlow'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const g = await assertTossRead(req)
  if (!g.ok) return gateResponse(g)
  const deps = flowDeps()
  const sv = await stockView(deps, new URL(req.url).searchParams.get('symbol'))
  if (!sv.ok) return flowError(sv)
  const ob = await deps.client.call<{ timestamp: string | null; asks: { price: string; volume: string }[]; bids: { price: string; volume: string }[] }>({ path: `/api/v1/orderbook?symbol=${encodeURIComponent(sv.view.symbol)}` })
  const side = (a: { price: string; volume: string }[]) => a.slice(0, 5).map(x => ({ price: Number(x.price), volume: Number(x.volume) }))
  return NextResponse.json({ ...sv.view, asks: ob.ok ? side(ob.result.asks) : [], bids: ob.ok ? side(ob.result.bids) : [], orderbookAt: ob.ok ? ob.result.timestamp : null }, { headers: NO_STORE })
}
```

- [ ] **Step 4: `src/app/api/toss/account/route.ts`**

```ts
// 토스 계좌 — 보유 종목 · 매수 가능 금액(원 · 달러). 계좌번호는 끝 4자리만(선생님 PC 전용)
import { NextResponse } from 'next/server'
import { assertTossRead, gateResponse, flowDeps, flowError, NO_STORE } from '@/lib/toss/gate'
import { brokerageAccount } from '@/lib/toss/orderFlow'

export const dynamic = 'force-dynamic'
const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : null }

export async function GET(req: Request) {
  const g = await assertTossRead(req)
  if (!g.ok) return gateResponse(g)
  const deps = flowDeps()
  const a = await brokerageAccount(deps)
  if (!a.ok) return flowError(a)
  const [h, krw, usd] = await Promise.all([
    deps.client.call<{ items: { symbol: string; name: string; currency: string; quantity: string; lastPrice: string; averagePurchasePrice: string; profitLoss: { rate: string } }[] }>({ path: '/api/v1/holdings', account: a.seq }),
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
```

- [ ] **Step 5: `src/app/api/toss/orders/route.ts`(GET)**

```ts
// 토스 주문 — GET 미체결/종료 목록 · POST 주문표 보내기(선생님 PC 전용 · 사람이 확인한 주문만)
import { NextResponse } from 'next/server'
import { assertTossRead, assertTossTrade, gateResponse, flowDeps, flowError, NO_STORE } from '@/lib/toss/gate'
import { brokerageAccount, sendTicket } from '@/lib/toss/orderFlow'
import { kstDate } from '@/lib/toss/orderLog'

export const dynamic = 'force-dynamic'
const n = (v: unknown) => { const x = Number(v); return v == null || !Number.isFinite(x) ? null : x }
interface TossOrder { orderId: string; symbol: string; side: string; orderType: string; status: string; price: string | null; quantity: string; currency: string; orderedAt: string; execution: { filledQuantity: string; averageFilledPrice: string | null; filledAt: string | null } }

export async function GET(req: Request) {
  const g = await assertTossRead(req)
  if (!g.ok) return gateResponse(g)
  const status = new URL(req.url).searchParams.get('status') === 'CLOSED' ? 'CLOSED' : 'OPEN'
  const deps = flowDeps()
  const a = await brokerageAccount(deps)
  if (!a.ok) return flowError(a)
  const today = kstDate(deps.now())
  const r = await deps.client.call<{ orders: TossOrder[] }>({ path: status === 'OPEN' ? '/api/v1/orders?status=OPEN' : `/api/v1/orders?status=CLOSED&from=${today}&to=${today}&limit=50`, account: a.seq })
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
```
(POST 는 Task 7 의 것이지만 같은 파일이라 여기서 함께 쓴다 — `assertTossTrade` 가 지킨다.)

- [ ] **Step 6: 확인** — `npm run check > .audit/toss-check.log 2>&1; echo EXIT=$?` → `EXIT=0`

- [ ] **Step 7: 커밋**

```bash
git add src/lib/toss/gate.ts src/app/api/toss/status/route.ts src/app/api/toss/quote/route.ts src/app/api/toss/account/route.ts src/app/api/toss/orders/route.ts
git commit -m "토스 주문 창구 — 문(조회·주문) + 조회 라우트(상태·시세·계좌·주문 목록) · 주문표 보내기"
```

---

### Task 7: 주문 라우트 (preview · cancel · modify)

**Files:**
- Create: `src/app/api/toss/orders/preview/route.ts`, `src/app/api/toss/orders/[id]/cancel/route.ts`, `src/app/api/toss/orders/[id]/modify/route.ts`

- [ ] **Step 1: `preview/route.ts`**

```ts
// 토스 주문 미리보기 — 검증을 통과한 주문만 60초짜리 주문표가 된다(토스 주문 주소는 부르지 않는다)
import { NextResponse } from 'next/server'
import { assertTossTrade, gateResponse, flowDeps, flowError, NO_STORE } from '@/lib/toss/gate'
import { previewOrder } from '@/lib/toss/orderFlow'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const g = await assertTossTrade(req)
  if (!g.ok) return gateResponse(g)
  const b = await req.json().catch(() => null) as Record<string, unknown> | null
  if (!b) return NextResponse.json({ error: 'invalid-request', message: '요청을 읽지 못했습니다.' }, { status: 400, headers: NO_STORE })
  const r = await previewOrder(flowDeps(), { symbol: b.symbol, side: b.side, orderType: b.orderType, quantity: b.quantity, price: b.price })
  return r.ok ? NextResponse.json(r.summary, { headers: NO_STORE }) : flowError(r)
}
```

- [ ] **Step 2: `[id]/cancel/route.ts`**

```ts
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
```

- [ ] **Step 3: `[id]/modify/route.ts`**

```ts
// 토스 주문 정정 — 바뀐 금액으로 1회 상한을 다시 잰 뒤에만 보낸다
import { NextResponse } from 'next/server'
import { assertTossTrade, gateResponse, flowDeps, flowError, NO_STORE } from '@/lib/toss/gate'
import { modifyOrder } from '@/lib/toss/orderFlow'

export const dynamic = 'force-dynamic'

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await assertTossTrade(req)
  if (!g.ok) return gateResponse(g)
  const { id } = await ctx.params
  const b = await req.json().catch(() => null) as Record<string, unknown> | null
  if (!b) return NextResponse.json({ error: 'invalid-request', message: '요청을 읽지 못했습니다.' }, { status: 400, headers: NO_STORE })
  const r = await modifyOrder(flowDeps(), id, { orderType: b.orderType, quantity: b.quantity, price: b.price })
  return r.ok ? NextResponse.json({ ok: true, orderId: r.orderId }, { headers: NO_STORE }) : flowError(r)
}
```

- [ ] **Step 4: 불변식 전체 통과**(이제 `--no-routes` 없이)

Run: `node scripts/verify-toss-trading.mjs > .audit/toss-verify.log 2>&1; echo EXIT=$?` → `EXIT=0` · 마지막 줄 `✅ 전부 통과 (토스 주문 창구)`
Run: `npm run check > .audit/toss-check.log 2>&1; echo EXIT=$?` → `EXIT=0`

- [ ] **Step 5: 문이 실제로 닫히는지 로컬 서버로 확인(스위치 꺼진 그대로 · 토스 주문 호출 없음)** — dev 서버(`preview_start`)에서

```bash
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://localhost:3000/api/toss/orders -H 'Content-Type: application/json' -H 'Origin: http://localhost:3000' -d '{"ticketId":"x"}'   # 403(로그인 안 한 요청 = not-owner)
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://localhost:3000/api/toss/orders/preview -H 'Content-Type: application/json' -d '{}'                                      # 403(출처 없음 = not-local)
curl -s http://localhost:3000/api/toss/status                                                                                                                                     # {"local":true,"owner":false,…}
```
Expected: 주석대로. 하나라도 200 이면 멈추고 원인을 찾는다.

- [ ] **Step 6: 커밋**

```bash
git add "src/app/api/toss/orders/preview/route.ts" "src/app/api/toss/orders/[id]/cancel/route.ts" "src/app/api/toss/orders/[id]/modify/route.ts" scripts/verify-toss-trading.mjs
git commit -m "토스 주문 창구 — 주문 라우트(미리보기·취소·정정) · 라우트 소스 불변식(전부 문 통과·캐시/DB 미사용)"
```

---

### Task 8: 화면 `/trade`

**Files:**
- Create: `src/app/trade/page.tsx`, `src/app/components/trade/HoldButton.tsx`, `src/app/components/trade/TradePanels.tsx`
- Modify: `src/middleware.ts`(35행 `protectedPaths` 배열에 `'/trade',` 추가)

화면은 표시일 뿐이다(안전은 서버 문). 그래서 여기서는 구조와 핵심 코드만 고정한다. 규칙: `'use client'` · 첫 줄 한국어 역할 주석 · 색/글자/라운드/여백은 `TK`/`FS`/`RAD`/`SP` 만(hex · fontSize 리터럴 금지 — 커밋 훅이 막는다) · 등락은 한국식(상승 `TK.red400` · 하락 `TK.blue400`) · 매수 버튼 `TK.red500` · 매도 버튼 `TK.blue500` · 문장 끝 콜론 금지 · 모든 fetch `cache: 'no-store'` · 터치 대상 44px 이상 · 좁은 폭은 `flex-wrap` + `flex: '1 1 320px'` 로 세 칸이 한 줄씩 쌓임.

- [ ] **Step 1: `HoldButton.tsx`(길게 누르기 — 전체 코드)**

```tsx
'use client'
// 길게 눌러야 실행되는 버튼 — 스친 클릭 · 엔터 한 번으로는 주문이 나가지 않는다(마우스 · 터치 · 키보드 공통)
import { useEffect, useRef, useState } from 'react'
import { TK, FS, RAD, SP } from '@/lib/theme'

export function HoldButton({ label, holdMs = 1500, color, disabled, onConfirm }: { label: string; holdMs?: number; color: string; disabled?: boolean; onConfirm: () => void }) {
  const [pct, setPct] = useState(0)
  const raf = useRef<number | null>(null), t0 = useRef(0), fired = useRef(false)
  const stop = () => { if (raf.current != null) cancelAnimationFrame(raf.current); raf.current = null; if (!fired.current) setPct(0) }
  const start = () => {
    if (disabled || raf.current != null) return
    fired.current = false; t0.current = performance.now()
    const tick = () => {
      const p = Math.min(1, (performance.now() - t0.current) / holdMs); setPct(p)
      if (p >= 1) { fired.current = true; raf.current = null; onConfirm(); return }
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
  }
  useEffect(() => () => { if (raf.current != null) cancelAnimationFrame(raf.current) }, [])
  return (
    <button type="button" disabled={disabled} aria-label={`${label} — ${holdMs / 1000}초 동안 길게 누르기`}
      onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      onKeyDown={e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) start() }} onKeyUp={stop} onBlur={stop}
      style={{ position: 'relative', overflow: 'hidden', width: '100%', minHeight: 56, border: 'none', borderRadius: RAD.md, background: disabled ? TK.line1 : color, color: TK.slate100, fontSize: FS.lg, fontWeight: 800, cursor: disabled ? 'not-allowed' : 'pointer', touchAction: 'none', userSelect: 'none', padding: SP.md }}>
      <span aria-hidden style={{ position: 'absolute', inset: 0, width: `${pct * 100}%`, background: TK.bg1, opacity: 0.35 }} />
      <span style={{ position: 'relative' }}>{pct > 0 && pct < 1 ? '계속 누르고 계세요…' : label}</span>
    </button>
  )
}
```

- [ ] **Step 2: `page.tsx` 상태 기계**

```ts
type Status = { local: boolean; owner: boolean; tradingEnabled: boolean; ownerConfigured?: boolean; keysConfigured?: boolean; limits?: { maxOrderKrw: number; maxDailyKrw: number }; usedTodayKrw?: number | null }
type Stage = 'form' | 'confirm' | 'sending' | 'done' | 'error'
```
- 마운트: `GET /api/toss/status` →
  - `local === false` → 한 장짜리 안내 "주문 창구는 선생님 PC 에서만 열립니다." (다른 요청 0)
  - `owner === false` → "선생님 계정으로 로그인해야 합니다." + `ownerConfigured === false` 면 "`.env.local` 의 `TOSS_OWNER_EMAIL` 이 비어 있습니다."
  - 그 밖 → 세 칸 화면. `tradingEnabled === false` 면 머리에 "주문 스위치가 꺼져 있습니다 — 지금은 조회만 됩니다" 띠를 띄우고 주문표의 "확인" 버튼을 잠근다.
- 폴링(탭이 보일 때만 — `document.visibilityState === 'visible'`): 고른 종목 `GET /api/toss/quote?symbol=` 2초 · `GET /api/toss/orders?status=OPEN` 3초 · `GET /api/toss/account` 15초 · `GET /api/toss/orders?status=CLOSED` 15초. 언마운트 · 종목 변경 시 타이머 정리. 로딩 · 실패 · 결과 상태는 같은 취소 가드 안에서 함께 확정한다.
- 주문표 "확인" → `POST /api/toss/orders/preview`(본문 `{symbol, side, orderType, quantity:Number, price:Number|null}`) → 성공 시 `stage='confirm'` + 요약 보관, 실패 시 `message` 를 주문표 아래에 그대로.
- 확인 화면: 요약(종목명 · 코드 · 매수/매도 · 지정가/시장가 · 수량 · 가격 · 총액(원화 환산 병기) · 예상 수수료 · 매수 가능/판매 가능 · 주문 뒤 오늘 남은 상한 · 계좌 끝 4자리 · 경고 목록) + 남은 시간(`expiresAt` 까지 초) + `HoldButton`("매수 주문 보내기"/"매도 주문 보내기") + "돌아가기". 60초가 지나면 버튼을 잠그고 "다시 확인"을 안내.
- 길게 누름 → `stage='sending'`(버튼 잠금 — 두 번 못 보낸다) → `POST /api/toss/orders {ticketId}` →
  - 200 → `stage='done'` "주문이 접수됐습니다" + 미체결 목록 즉시 새로 받기 + 상태(`status`) 새로 받기
  - `retryable === true` → `stage='confirm'` 유지 + 메시지 + 같은 `ticketId` 로 다시 보내기 허용
  - 그 밖 → `stage='error'` + `message`(토스 문구 그대로) + "주문표로 돌아가기"
- 미체결 행: "취소" → 그 행이 한 번 더 묻는 확인 줄로 바뀐다("이 주문을 취소할까요? [취소하기] [아니오]") → `POST /api/toss/orders/{id}/cancel`. "정정" → 가격(국내는 수량도) 입력 줄 → `HoldButton`("정정 보내기", `holdMs=1000`) → `POST …/modify`.
- 보유 종목 행을 누르면 그 종목이 왼쪽 칸에 선택된다(매도하기 쉽게).
- 모든 POST 는 `headers: { 'Content-Type': 'application/json' }`(브라우저가 `Origin` 을 붙인다 — 문이 본다).

- [ ] **Step 3: `TradePanels.tsx`** — 표시 전용 컴포넌트 세 개를 한 파일에(각 100줄 안쪽):
  - `QuotePanel({ quote })` — 이름 · 현재가(큰 글자 `FS.h1`) · 호가 5단(매도 위 · 매수 아래 · 잔량) · 상/하한가 · 기준 시각 · 거래정지면 경고.
  - `OrderForm({ quote, status, account, onPreview, busy, error })` — 매수/매도 토글 · 지정가/시장가 토글 · 수량 · 가격(지정가만 · 호가를 누르면 그 가격이 들어간다) · 예상 금액 · 오늘 남은 상한 막대 · "확인" 버튼.
  - `MyOrders({ open, closed, holdings, buyingPower, onCancel, onModify, onPick })` — 미체결 · 오늘 체결 · 보유 · 매수 가능(원 · 달러).
  숫자 표기: 원 `toLocaleString('ko-KR') + '원'` · 달러 `'$' + toFixed(2)`.

- [ ] **Step 4: 미들웨어** — `src/middleware.ts` 의 `protectedPaths` 에 `'/trade', // 💹 토스 주문 창구(선생님 PC 전용 — 문은 API 가 지킨다)` 한 줄 추가.

- [ ] **Step 5: 확인** — `npm run check` → `EXIT=0` · `npm run check:build > .audit/toss-build.log 2>&1; echo EXIT=$?` → `EXIT=0`. dev 서버에서 로그인 없이 `/trade` → `/login?next=/trade` 로 넘어감. (로그인 상태 화면은 Task 10 에서 사용자와 함께.)

- [ ] **Step 6: 커밋**

```bash
git add src/app/trade/page.tsx src/app/components/trade/HoldButton.tsx src/app/components/trade/TradePanels.tsx src/middleware.ts
git commit -m "토스 주문 창구 — /trade 화면(종목·주문표·확인 길게 누르기·내 주문) · 로그인 필요 목록에 추가"
```

---

### Task 9: 야간 감사 · 원칙 문구 · 기록

**Files:**
- Modify: `scripts/nightly-audit.mjs`(92행 `verify-six-assets` 항목 아래에 한 줄)
- Modify: `CLAUDE.md`, `docs/history/2026-12.md`, `docs/README.md`, `docs/toss-trading/checklist.md`

- [ ] **Step 1: 야간 감사 등록** — `verify-six-assets` 줄 아래에:

```js
  { file: 'scripts/verify-toss-trading.mjs', label: '토스 주문 창구 — 다섯 문(스위치·장소·출처·사람·금액) · 주문표 재전송 = 같은 번호 · 기록 먼저 · 토큰 단일 비행 · 라우트 전부 문 통과(가짜 fetch · 실제 토스 호출 0)' },
```

- [ ] **Step 2: CLAUDE.md** — 절대 원칙 첫 항목을 아래로 바꾼다(사용자 승인 2026-12-04):

```
- **⛔ 자동매매 금지** — **자동 주문은 어떤 경우에도 없다.** 예약 · 반복 · 일괄 · 신호 연동 · AI 가 내는 주문을 만들지 않는다. 주문은 소유자(선생님)가 **이 PC 의 `/trade`** 에서 미리보기 → 길게 누르기 두 단계로 직접 확인한 것만 나간다. 다섯 문(스위치 `TOSS_TRADING_ENABLED === 'true'` · 장소 localhost · 사람 `assertTossOwner` · 금액 상한 · 중복 방지) · `docs/toss-trading/plan.md`. 토스 주문 주소를 부르는 코드는 `src/lib/toss/orderFlow.ts` 하나뿐이다(불변식 `verify-toss-trading`).
```
환경변수 절의 TOSS 줄 아래에 추가:
```
TOSS_TRADING_ENABLED=false      # 💹 주문 스위치 — 정확히 true 일 때만 주문이 나간다(줄 끝에 주석을 붙이지 말 것 · Vercel 에는 넣지 않는다)
TOSS_MAX_ORDER_KRW=1000000 / TOSS_MAX_DAILY_KRW=5000000   # 주문 상한(없으면 이 기본값 · 못 읽는 값도 기본값)
```
그리고 "코드가 읽는 환경변수는 위 22개" 문단의 `TOSS_TRADING_ENABLED 는 코드 어디서도 읽지 않는다 …` 문장을 "`TOSS_TRADING_ENABLED` · `TOSS_MAX_ORDER_KRW` · `TOSS_MAX_DAILY_KRW` 는 `lib/toss/guard` 가 읽는다(2026-12-04 주문 창구)."로 바꾸고 개수를 25개로 고친다. 히스토리 색인의 2026-12 줄 끝에 " · 💹 토스 주문 창구(선생님 PC 전용 · 다섯 문 · 주문표)" 를 덧붙인다.

- [ ] **Step 3: 기록** — `docs/history/2026-12.md` 에 "## 2026-12-04 · 💹 토스 주문 창구" 절(무엇을 만들었나 · Phase 0 에서 알게 된 제약 4개 · 다섯 문 · 내가 실주문을 호출하지 않은 것 · 사용자 첫 실주문 대기) · `docs/README.md` 문서 목록에 한 줄 · `checklist.md` 체크.

- [ ] **Step 4: 확인 · 커밋**

Run: `node scripts/verify-toss-trading.mjs > .audit/toss-verify.log 2>&1; echo EXIT=$?` → `EXIT=0`
```bash
git add scripts/nightly-audit.mjs CLAUDE.md docs/history/2026-12.md docs/README.md docs/toss-trading/checklist.md
git commit -m "토스 주문 창구 — 야간 감사 등록 · 자동매매 금지 원칙 문구(자동 주문 없음·소유자 두 단계 확인만) · 환경변수 · 기록"
```
Push: `git push origin feat/student-market` · `git push origin feat/student-market:main`. **배포는 해도 되고 안 해도 된다** — 배포본에서는 문이 닫혀 `/trade` 가 안내문만 보여 준다(`VERCEL` 환경). 배포한다면 프로덕션에서 `GET /api/toss/status` 가 `{"local":false,…}` 인지 확인.

---

### Task 10: 사용자와 함께 — 첫 실주문 (에이전트는 누르지 않는다)

- [ ] **Step 1: 사용자에게 안내**(그대로 전달)
  1. `.env.local` 에 `TOSS_OWNER_EMAIL=<선생님 로그인 메일>` · `TOSS_TRADING_ENABLED=true`(줄 끝 주석 없이) 를 넣고 dev 서버를 다시 켠다.
  2. 토스증권 앱 → 거래소 설정을 '통합'으로.
  3. `http://localhost:3000/trade` 를 열어 보유 · 매수 가능 금액이 토스 앱과 같은지 본다.
  4. 평소 아는 종목 1주를 **하한가 근처의 지정가 매수**로 넣는다(체결되지 않는다) → 확인 화면의 금액 · 종목을 읽고 길게 누른다.
  5. 미체결 목록에 뜨면 "취소" → 사라지는지, 토스 앱에서도 같은지 본다.
  6. `.toss/orders-2026-12.jsonl` 에 줄이 쌓였는지 본다.
- [ ] **Step 2: 에이전트가 하는 것** — 사용자가 3번까지 한 뒤, 로그인된 내장 브라우저로 `/trade` 를 세 폭(1280 · 768 · 375)에서 **보기만** 한다(겹침 · 잘림 · 콘솔 오류). 주문표 "확인" · 길게 누르기 · 취소 · 정정 버튼은 누르지 않는다.
- [ ] **Step 3: 결과 기록** — 사용자가 알려 준 결과(성공 · 토스 오류 코드)를 `context-notes.md` 에 남기고 체크리스트 마지막 줄을 닫는다.

---

## Self-Review 결과
- **설계 대조**: 다섯 문 → Task 1(판정) · 6(적용) · 5(금액 · 중복) / 미리보기 주문표 → Task 4 · 5 / PC 파일 기록 → Task 3 / 토큰 1개 → Task 2 / 화면 → Task 8 / 불변식 · 야간 → Task 1~5 · 9 / 원칙 문구 → Task 9 / 첫 실주문 → Task 10. 설계의 "오류 코드 → 한국어 문구(guard)"는 **뺐다** — 토스가 한국어 `message` 를 주므로 그대로 쓰고(실측), 우리 코드만 문구를 가진다. `plan.md` 구조 표에 `orderFlow.ts` 가 빠져 있어 이 계획에서 추가했다(plan.md 도 Task 9 에서 한 줄 고친다).
- **빈칸**: Task 8 은 의도적으로 구조 명세(머리말에 사유) — 그 밖에 미정 · 생략 없음.
- **이름 일치**: `tradingEnabled` · `isLocalRuntime` · `isLocalOrigin` · `readGate` · `tradeGate` · `readLimits` · `normalizeSymbol` · `validateDraft` · `tossOrderBody`(guard) / `createTossClient` · `tossClient` · `call` · `token`(client) / `appendLog` · `readDay` · `sumUsedKrw` · `kstDate`(orderLog) / `createTicketStore` · `ticketStore` · `put` · `get` · `finish`(tickets) / `previewOrder` · `sendTicket` · `cancelOrder` · `modifyOrder` · `stockView` · `brokerageAccount`(orderFlow) / `assertTossRead` · `assertTossTrade` · `gateResponse` · `flowDeps` · `flowError` · `NO_STORE`(gate) — 검사 코드와 구현이 같은 이름을 쓴다.
