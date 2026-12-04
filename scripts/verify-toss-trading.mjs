// 🔒 토스 주문 창구 불변식 — 다섯 문 · 상한 · 주문표 · 재전송 · 토큰 단일 비행을 실제 lib 로 검사(가짜 fetch · 실제 토스 호출 0)
import { execSync } from 'node:child_process'
import { existsSync, writeFileSync, rmSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import Module from 'node:module'

const ROOT = 'C:/Users/lindo/investment-school-portfolio'
const OUT = `${ROOT}/.bt-toss`
const LIBS = ['toss/guard']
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
check('검증: 시장가는 현재가 × 1.1 로 잰다(국내는 상한가가 더 낮으면 상한가) · 소수 오차로 1원이 더 붙지 않는다', (r => r.ok && r.refPrice === 77000 && r.amountKrw === 770000)(v({ symbol: '005930', side: 'BUY', orderType: 'MARKET', quantity: 10 }, kr)) && (r => r.ok && r.refPrice === 72000)(v({ symbol: '005930', side: 'BUY', orderType: 'MARKET', quantity: 1 }, { ...kr, upperLimitPrice: 72000 })))
check('검증: 미국 주식은 환율로 원화 환산 — 3주 × $200 × 1,400 = 840,000원', (r => r.ok && r.amountKrw === 840000 && r.amountNative === 600)(v({ symbol: 'AAPL', side: 'BUY', orderType: 'LIMIT', quantity: 3, price: 200 }, us)))
check('검증: 미국 시장가 — $200 × 1.1 × 2 × 1,400 = 정확히 616,000원', (r => r.ok && r.amountKrw === 616000 && r.refPrice === 220)(v({ symbol: 'AAPL', side: 'BUY', orderType: 'MARKET', quantity: 2 }, us)))
check('검증: 미국인데 환율이 없으면 거부(no-fx) · 현재가가 없으면 거부(no-reference-price)', v({ symbol: 'AAPL', side: 'BUY', orderType: 'LIMIT', quantity: 1, price: 200 }, { ...us, usdKrw: null }).code === 'no-fx' && v({ symbol: '005930', side: 'BUY', orderType: 'MARKET', quantity: 1 }, { ...kr, lastPrice: 0 }).code === 'no-reference-price')
check('검증: 수량은 양의 정수만', [0, -1, 1.5, NaN, Infinity, '3'].every(q => v({ symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: q, price: 70000 }, kr).code === 'invalid-quantity'))
check('검증: 지정가는 가격 필수(국내는 정수) · 시장가는 가격 금지', v({ symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 1 }, kr).code === 'invalid-price' && v({ symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 1, price: 70000.5 }, kr).code === 'invalid-price' && v({ symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 1, price: -1 }, kr).code === 'invalid-price' && v({ symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 1, price: '70000' }, kr).code === 'invalid-price' && v({ symbol: '005930', side: 'BUY', orderType: 'MARKET', quantity: 1, price: 70000 }, kr).code === 'invalid-price')
check('검증: 방향 · 호가 유형 · 심볼 형식', v({ symbol: '005930', side: 'HOLD', orderType: 'LIMIT', quantity: 1, price: 1 }, kr).code === 'invalid-side' && v({ symbol: '005930', side: 'BUY', orderType: 'STOP', quantity: 1, price: 1 }, kr).code === 'invalid-order-type' && v({ symbol: 'a b;', side: 'BUY', orderType: 'LIMIT', quantity: 1, price: 1 }, kr).code === 'invalid-symbol')
check('심볼 정리: 앞뒤 공백 · 소문자 → 대문자 · 허용 문자만', G.normalizeSymbol(' aapl ') === 'AAPL' && G.normalizeSymbol('brk.b') === 'BRK.B' && G.normalizeSymbol('005930') === '005930' && G.normalizeSymbol('0101n0') === '0101N0' && [null, '', 'a b', 'x'.repeat(13), '../x', 'A;B'].every(s => G.normalizeSymbol(s) === null))
check('토스로 보낼 본문: 지정가는 price 포함 · 시장가는 price 없음 · 숫자는 문자열 · 금지 항목 없음', JSON.stringify(G.tossOrderBody({ symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 10, price: 70000 }, 'cid-1')) === JSON.stringify({ clientOrderId: 'cid-1', symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: '10', price: '70000' }) && !('price' in G.tossOrderBody({ symbol: 'AAPL', side: 'SELL', orderType: 'MARKET', quantity: 2 }, 'cid-2')) && ['orderAmount', 'confirmHighValueOrder', 'timeInForce'].every(k => !(k in G.tossOrderBody({ symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 1, price: 1 }, 'c'))))

if (process.argv.includes('--guard-only')) { console.log(fails ? `❌ ${fails}건 실패` : '✅ guard 통과'); process.exit(fails ? 1 : 0) }
// (작업 2~5 가 여기 아래에 검사를 덧붙인다)

console.log(fails ? `❌ ${fails}건 실패 (토스 주문 창구)` : '✅ 전부 통과 (토스 주문 창구)')
process.exitCode = fails ? 1 : 0
