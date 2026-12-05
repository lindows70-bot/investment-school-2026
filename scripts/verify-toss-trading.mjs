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
  check('클라이언트: 계좌 헤더 · JSON 본문', a.ok && last.headers['X-Tossinvest-Account'] === '7' && last.headers['Content-Type'] === 'application/json' && last.body === '{"symbol":"005930"}')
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
  check('미리보기 응답에 계좌번호가 없다(끝 4자리만)', !JSON.stringify(pv).includes('12345678901') && pv.summary.accountLast4 === '8901')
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
  check('처리 중(409) 은 결과 모름으로 둔다', !r3.ok && r3.retryable === true)
  w.state.fail = { status: 500, code: 'internal-error' }
  const pv3 = await OF.previewOrder(w.deps, { symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 1, price: 70000 })
  check('5xx 도 결과 모름으로 둔다', (await OF.sendTicket(w.deps, pv3.summary.ticketId)).retryable === true)
  rmSync(w.dir, { recursive: true, force: true })
}
{
  const w = world()
  const over = await OF.previewOrder(w.deps, { symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: 15, price: 70000 })
  check('미리보기: 1회 상한을 넘으면 주문표를 만들지 않는다', !over.ok && over.code === 'over-order-limit')
  const sellTooMany = await OF.previewOrder(w.deps, { symbol: '005930', side: 'SELL', orderType: 'LIMIT', quantity: 101, price: 7000 })
  check('미리보기: 판매 가능 수량보다 많이 팔 수 없다', !sellTooMany.ok && sellTooMany.code === 'over-sellable')
  const us = await OF.previewOrder(w.deps, { symbol: 'aapl', side: 'BUY', orderType: 'MARKET', quantity: 2 })
  check('미리보기: 미국 시장가 — $200 × 1.1 × 2 × 1,400 = 616,000원 · 통화는 달러', us.ok && us.summary.symbol === 'AAPL' && us.summary.currency === 'USD' && us.summary.amountKrw === 616000 && us.summary.usdKrw === 1400)
  const garbage = await OF.previewOrder(w.deps, { symbol: '005930', side: 'BUY', orderType: 'LIMIT', quantity: '10', price: '70000' })
  check('미리보기: 숫자가 아닌 수량 · 가격은 거부(문자열을 숫자로 바꿔 주지 않는다)', !garbage.ok && garbage.code === 'invalid-quantity')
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
  check('취소: 토스 취소 주소 한 번 · 기록 두 줄(전 · 후) · 누적 불변', c.ok && c.orderId === 'ord-9-new' && w.f.calls.filter(x => x.method === 'POST' && x.path === '/api/v1/orders/ord-9/cancel').length === 1 && OL.readDay('2026-12-04', w.dir).filter(e => e.kind === 'cancel').length === 2 && OL.sumUsedKrw(OL.readDay('2026-12-04', w.dir)) === 0)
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
  const rc = await OF.cancelOrder(bad, 'ord-1')
  check('기록을 못 쓰면 취소 · 정정도 보내지 않는다', !rc.ok && rc.code === 'log-unavailable' && w.orderPosts() === 0)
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
  check('라우트: 토스 라우트가 9개 있다(status · quote · book · candles · account · orders · orders/preview · orders/[id]/cancel · orders/[id]/modify)', routes.length === 9 || process.argv.includes('--no-routes'), `${routes.length}개`)
  const apiDir = `${ROOT}/src/app/api`
  const others = walk(apiDir).filter(p => !p.replace(/\\/g, '/').includes('/api/toss/'))
  check('토스 주문 주소를 부르는 곳은 lib/toss/orderFlow 뿐(다른 라우트 · 크론에 없다)', others.every(p => !/toss\/orderFlow|sendTicket\(|\/api\/v1\/orders/.test(readFileSync(p, 'utf8'))))
  const libDir = `${ROOT}/src/lib`
  const walkTs = (d, out = []) => { for (const n of readdirSync(d)) { const p = path.join(d, n); if (statSync(p).isDirectory()) walkTs(p, out); else if (/\.tsx?$/.test(n)) out.push(p) } return out }
  const callers = walkTs(libDir).concat(walkTs(`${ROOT}/src/app`)).filter(p => /\/api\/v1\/orders/.test(readFileSync(p, 'utf8'))).map(p => path.relative(ROOT, p).replace(/\\/g, '/'))
  check('코드 전체에서 토스 주문 주소 문자열이 있는 파일은 orderFlow 와 주문 목록 라우트뿐', callers.every(p => p === 'src/lib/toss/orderFlow.ts' || p === 'src/app/api/toss/orders/route.ts'), callers.join(', '))
}

console.log(fails ? `❌ ${fails}건 실패 (토스 주문 창구)` : '✅ 전부 통과 (토스 주문 창구)')
process.exitCode = fails ? 1 : 0
