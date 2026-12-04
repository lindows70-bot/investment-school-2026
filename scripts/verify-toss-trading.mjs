// 🔒 토스 주문 창구 불변식 — 다섯 문 · 상한 · 주문표 · 재전송 · 토큰 단일 비행을 실제 lib 로 검사(가짜 fetch · 실제 토스 호출 0)
import { execSync } from 'node:child_process'
import { existsSync, writeFileSync, rmSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import Module from 'node:module'

const ROOT = 'C:/Users/lindo/investment-school-portfolio'
const OUT = `${ROOT}/.bt-toss`
const LIBS = ['toss/guard', 'toss/client', 'toss/orderLog', 'toss/tickets']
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
// (작업 5 가 여기 아래에 검사를 덧붙인다)

console.log(fails ? `❌ ${fails}건 실패 (토스 주문 창구)` : '✅ 전부 통과 (토스 주문 창구)')
process.exitCode = fails ? 1 : 0
