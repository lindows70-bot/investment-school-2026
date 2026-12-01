// 🔒 공용 lib 단위 불변식(2026-10-19 8차 점검) — 6·7차에서 새로 만든 공용 fetcher·규칙표가 '글자만 같은 복제'가 아니라 **같은 결과**를 내는지.
//   실제 lib 를 컴파일해 부른다(재구현 금지 — CLAUDE.md lib 단위검증 레시피). 네트워크는 쓰지 않는다(순수 함수만).
import { execSync } from 'node:child_process'
import { existsSync, writeFileSync, rmSync } from 'node:fs'
import Module from 'node:module'

const ROOT = 'C:/Users/lindo/investment-school-portfolio'
const OUT = `${ROOT}/.bt-shared-libs`
const LIBS = ['googleNews', 'upbit', 'assetRoleRules', 'classifyAsset', 'assetClassifier', 'chunkReload', 'fred', 'kst', 'studentCharts', 'capexCash', 'crisisSignal', 'usMargin', 'leverageLevel', 'fedModel', 'vixHistory', 'guru13fParse', 'guru13fTickers', 'bottomSignals', 'assetCorr', 'sixAssets']

writeFileSync(`${ROOT}/.bt-shared-libs.tsconfig.json`, JSON.stringify({
  extends: `${ROOT}/tsconfig.json`,
  compilerOptions: { outDir: OUT, module: 'commonjs', moduleResolution: 'node', noEmit: false, declaration: false, incremental: false, noEmitOnError: true, target: 'es2020', rootDir: `${ROOT}/src` },
  include: [`${ROOT}/next-env.d.ts`, ...LIBS.map(l => `${ROOT}/src/lib/${l}.ts`)],
}, null, 2))
rmSync(OUT, { recursive: true, force: true })
try { execSync(`npx tsc -p "${ROOT}/.bt-shared-libs.tsconfig.json"`, { stdio: 'pipe' }) }
catch (e) { console.log(e.stdout?.toString() ?? ''); console.log(e.stderr?.toString() ?? ''); process.exit(1) }
for (const l of LIBS) if (!existsSync(`${OUT}/lib/${l}.js`)) { console.log(`❌ 컴파일 결과 없음: ${l}`); process.exit(1) }

const orig = Module._resolveFilename
Module._resolveFilename = function (r, ...a) { return orig.call(this, r.startsWith('@/') ? `${OUT}/${r.slice(2)}` : r, ...a) }
const require = Module.createRequire(import.meta.url)
const GN = require(`${OUT}/lib/googleNews.js`)
const UP = require(`${OUT}/lib/upbit.js`)
const RR = require(`${OUT}/lib/assetRoleRules.js`)
const CA = require(`${OUT}/lib/classifyAsset.js`)
const CR = require(`${OUT}/lib/chunkReload.js`)
const FR = require(`${OUT}/lib/fred.js`)
const KST = require(`${OUT}/lib/kst.js`)
const SC = require(`${OUT}/lib/studentCharts.js`)
const CX = require(`${OUT}/lib/capexCash.js`)
const CS = require(`${OUT}/lib/crisisSignal.js`)
const UM = require(`${OUT}/lib/usMargin.js`)
const LV = require(`${OUT}/lib/leverageLevel.js`)
const FM = require(`${OUT}/lib/fedModel.js`)
const VX = require(`${OUT}/lib/vixHistory.js`)
const BS = require(`${OUT}/lib/bottomSignals.js`)
const GP = require(`${OUT}/lib/guru13fParse.js`)
const GT = require(`${OUT}/lib/guru13fTickers.js`)
const AC = require(`${OUT}/lib/assetCorr.js`)
const SA = require(`${OUT}/lib/sixAssets.js`)

let fails = 0
const check = (name, ok, extra = '') => { console.log(`${ok ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) fails++ }

// ── 구글 뉴스 RSS 파서 — CDATA·일반 제목 · 링크 http 만 · pubDate → YYYY-MM-DD · 매체 · take ──
const xml = `<?xml version="1.0"?><rss><channel><title>"삼성전자" - Google 뉴스</title>
<item><title><![CDATA[삼성전자 3분기 실적 &amp; 전망 - 한국경제]]></title><link>https://news.google.com/rss/articles/abc</link><pubDate>Thu, 16 Oct 2026 23:10:00 GMT</pubDate><source url="https://hankyung.com">한국경제</source></item>
<item><title>두번째 기사</title><link>javascript:void(0)</link><pubDate>not a date</pubDate></item>
<item><title></title><link>https://x</link></item>
<item><title>세번째</title><link>https://news.google.com/3</link><pubDate>Fri, 17 Oct 2026 01:00:00 GMT</pubDate></item>
</channel></rss>`
const items = GN.parseGoogleNewsXml(xml)
check('RSS: 제목 없는 항목은 빼고 3건 · 채널 제목(피드 제목)은 항목이 아니다', items.length === 3 && items.every(i => !/Google 뉴스/.test(i.title)))
check('RSS: CDATA 제목 + &amp; 디코드 · 링크 · 날짜(UTC) · 매체', items[0].title === '삼성전자 3분기 실적 & 전망 - 한국경제' && items[0].link === 'https://news.google.com/rss/articles/abc' && items[0].date === '2026-10-16' && items[0].source === '한국경제')
check('RSS: http(s) 아닌 링크는 null · 못 읽는 날짜는 null(지어내지 않는다)', items[1].link === null && items[1].date === null)
check('RSS: take 로 앞에서 자른다', GN.parseGoogleNewsXml(xml, 1).length === 1)

// ── 업비트 마켓 코드 ──
check('업비트: XRP → KRW-XRP · krw-btc → KRW-BTC(이미 KRW- 면 그대로)', UP.upbitMarketOf('xrp') === 'KRW-XRP' && UP.upbitMarketOf('KRW-BTC') === 'KRW-BTC')

// ── 역할 규칙표 + 2분류 ↔ 5분류 접힘 일치(표본) ──
const samples = [
  ['SPY', 'SPDR S&P 500 ETF Trust', 'US', 'CORE'], ['QQQ', 'Invesco QQQ Trust', 'US', 'CORE'], ['TLT', 'iShares 20+ Year Treasury Bond ETF', 'US', 'CORE'],
  ['GLD', 'SPDR Gold Shares', 'US', 'SATELLITE'], ['PSLV', 'Sprott Physical Silver Trust', 'US', 'SATELLITE'], ['SOXL', 'Direxion Daily Semiconductor Bull 3X', 'US', 'SATELLITE'],
  ['NVDA', 'NVIDIA', 'US', 'SATELLITE'], ['GS', 'Goldman Sachs', 'US', 'SATELLITE'], ['BTC', '비트코인', 'CRYPTO', 'SATELLITE'],
  ['069500', 'KODEX 200', 'KR', 'CORE'], ['360750', 'TIGER 미국S&P500', 'KR', 'CORE'], ['148070', 'KOSEF 국고채10년', 'KR', 'CORE'],
  ['005930', '삼성전자', 'KR', 'SATELLITE'], ['091160', 'KODEX 반도체', 'KR', 'SATELLITE'],
]
for (const [t, n, m, want] of samples) check(`역할 2분류: ${n}(${t}) = ${want}`, CA.classifyAsset(t, n, m) === want, `got ${CA.classifyAsset(t, n, m)}`)
// ⚠️ isCommodityLike 는 이름 글자('GOLD')로 보므로 골드만삭스도 참이다 — 규칙표는 **ETF 에만** 적용되고(위 표본에서 GS 는 STOCK → 새틀라이트), 그래서 주식엔 닿지 않는다
check('규칙표: 레버리지(SOXL·곱버스) · 채권(TLT·국고채) · 광의지수(SPY·KODEX 200) · 원자재(GOLD)', RR.isLeverage('SOXL', '') && RR.isLeverage('X', 'KODEX 200 곱버스') && RR.isBond('TLT', '') && RR.isBond('X', 'TIGER 국고채30년') && RR.isBroadIndex('SPY', '') && RR.isBroadIndex('X', 'KODEX 200') && RR.isCommodityLike('X', 'SPDR Gold Shares'))

// ── ChunkLoadError 판별 ──
check('청크 오류 판별: ChunkLoadError · Loading chunk 123 failed · 동적 import 실패 = 참 · 일반 TypeError = 거짓',
  CR.isChunkLoadError({ name: 'ChunkLoadError', message: 'x' }) && CR.isChunkLoadError(new Error('Loading chunk 4bd1 failed.')) && CR.isChunkLoadError(new Error('Failed to fetch dynamically imported module: https://x/a.js')) && !CR.isChunkLoadError(new TypeError('x is not a function')))

// ── FRED URL 직렬화 ──
const u = FR.buildFredUrl('CPIAUCSL', 'KEY', { sort_order: 'desc', limit: 14, units: undefined, observation_start: '' }, '&units=pc1')
check('FRED URL: series·key·json 기본 + 정의된 파라미터만 + extra 조각 그대로', u.startsWith('https://api.stlouisfed.org/fred/series/observations?') && /series_id=CPIAUCSL/.test(u) && /api_key=KEY/.test(u) && /file_type=json/.test(u) && /sort_order=desc/.test(u) && /limit=14/.test(u) && !/units=&|observation_start=/.test(u) && u.endsWith('&units=pc1'))

// ── KST 달력일 ──
check('KST: UTC 2026-10-18 15:30 = 한국 10-19 · UTC 14:59 = 10-18', KST.kstDate(new Date('2026-10-18T15:30:00Z')) === '2026-10-19' && KST.kstDate(new Date('2026-10-18T14:59:00Z')) === '2026-10-18' && KST.kstMonth(new Date('2026-10-31T16:00:00Z')) === '2026-11')

// ── 학생 차트 자료 고르기(내 종목 차트 · 코인 차트 · 2026-11-14) ──
{
  const D = 86_400_000, t0 = Date.parse('2026-01-05T00:00:00+09:00')
  const line = n => Array.from({ length: n }, (_, i) => ({ t: t0 + i * D, v: 100 + i }))
  const week = n => Array.from({ length: n }, (_, i) => ({ t: t0 + i * 7 * D, v: 100 + i }))
  const ohlcDay = n => Array.from({ length: n }, (_, i) => ({ date: new Date(t0 + 9 * 3600_000 + i * D).toISOString().slice(0, 10), open: 1, high: 1, low: 1, close: 200 + i, volume: 0 }))
  const ohlcWeek = n => Array.from({ length: n }, (_, i) => ({ date: new Date(t0 + 9 * 3600_000 + i * 7 * D).toISOString().slice(0, 10), close: 300 + i }))
  const stock = { charts: { '1D': line(60), '1W': week(60), '1M': line(60) }, ohlcCharts: {} }
  const coin = { charts: { '1D': line(24), '1W': line(7), '1M': line(30), '1Y': [] }, ohlcCharts: { '1M': ohlcDay(90), '1Y': ohlcWeek(52) } }
  check('차트: 주식 3개월 = 일봉 60 · 1년 = 주봉 최근 53점(52주) · 5년 = 월봉 60', SC.holdingSeries('US', stock, '3M').pts.length === 60 && SC.holdingSeries('KR', stock, '1Y').pts.length === 53 && SC.holdingSeries('KR', stock, '1Y').pts[52].v === 159 && SC.holdingSeries('US', stock, '5Y').pts.length === 60)
  const c5 = SC.holdingSeries('CRYPTO', coin, '5Y')
  check('차트: 코인 보유 3개월 = 캔들 일봉 90 · 1년 = 주봉 52 · 5년은 1년 자료 + 그렇다는 한마디', SC.holdingSeries('CRYPTO', coin, '3M').pts.length === 90 && SC.holdingSeries('CRYPTO', coin, '1Y').note === null && c5.pts.length === 52 && /1년까지/.test(c5.note ?? ''))
  check('차트: 코인 5기간 = 시간봉 24 · 일봉 7 · 일봉 30 · 캔들 90 · 캔들 52', ['1D', '1W', '1M', '3M', '1Y'].map(r => SC.coinSeries(coin, r).length).join(',') === '24,7,30,90,52')
  const flat = { charts: { '1D': Array.from({ length: 24 }, (_, i) => ({ t: t0 + i * 3600_000, v: 5 })) }, ohlcCharts: {} }
  check('차트: 코인 직선(조회 실패 때 API 가 채운 현재가)은 버린다 · 주식은 평평해도 둔다', SC.coinSeries(flat, '1D').length === 0 && SC.cleanLine(flat.charts['1D'], false).length === 24)
  const wk = SC.ohlcToLine(ohlcWeek(3), 7, t0 + 16 * D)
  check('차트: 주봉은 봉의 끝날에 놓고 진행 중인 마지막 봉은 지금을 넘지 않는다', wk[0].t === t0 + 6 * D && wk[1].t === t0 + 13 * D && wk[2].t === t0 + 16 * D)
  check('차트: 캔들 날짜는 한국 자정 · 못 읽는 행은 버린다', SC.ohlcToLine([{ date: '2026-01-05', close: 10 }, { date: 'x', close: 11 }, { date: '2026-01-06', close: 0 }, { date: '2026-01-07', close: 12 }])[0].t === t0 && SC.ohlcToLine([{ date: '2026-01-05', close: 10 }, { date: 'x', close: 11 }, { date: '2026-01-07', close: 12 }]).length === 2)
  check('차트: 기간 등락 = 첫 점 대비 마지막 점 · 점이 하나면 null(0% 로 꾸미지 않는다)', Math.abs(SC.periodChangePct([{ t: 1, v: 100 }, { t: 2, v: 80 }, { t: 3, v: 125 }]) - 25) < 1e-9 && SC.periodChangePct([{ t: 1, v: 100 }]) === null)
  check('차트: 간격 이름 — 일봉 7개 = 7일 · 일봉 60 = 2개월 · 주봉 53 = 12개월 · 월 간격 60 = 5년', SC.spanLabel(line(7)) === '최근 7일' && SC.spanLabel(line(60)) === '최근 2개월' && SC.spanLabel(week(53)) === '최근 12개월' && SC.spanLabel(Array.from({ length: 60 }, (_, i) => ({ t: t0 + i * 30.44 * D, v: 1 + i }))) === '최근 5년')
  check('차트: 평단 선은 최저의 절반~최고의 두 배 안일 때만(밖이면 선 하나가 흐름을 납작하게 만든다)', SC.avgInRange(120, line(60)) && SC.avgInRange(50, line(60)) && !SC.avgInRange(49, line(60)) && !SC.avgInRange(400, line(60)) && !SC.avgInRange(null, line(60)) && !SC.avgInRange(0, line(60)))
  const hl = SC.highLow([{ t: 1, v: 5 }, { t: 2, v: 9 }, { t: 3, v: 2 }, { t: 4, v: 9 }])
  check('차트: 최고·최저 점(같은 값이면 먼저 나온 점) · 평평하면 null', hl.hi.t === 2 && hl.lo.t === 3 && SC.highLow([{ t: 1, v: 5 }, { t: 2, v: 5 }]) === null)
  // 최고 대비 — 봉의 장중 고가로(선의 마감가 점으로 재면 긴 기간의 최고가 짧은 기간보다 낮게 나올 수 있다)
  const bar = (date, high, close) => ({ date, open: close, high, low: close, close })
  const hsrc = { ohlcCharts: {
    '1D': [bar('2026-11-25', 110, 100), bar('2026-11-26', 130, 105), bar('2026-11-27', 108, 104)],
    '1W': [...Array.from({ length: 10 }, (_, k) => bar(`2025-0${(k % 9) + 1}-01`, 300, 90)), ...Array.from({ length: 52 }, () => bar('2026-06-01', 120, 100)), bar('2026-11-23', 130, 104)],
    '1M': [bar('2022-01-01', 300, 90), bar('2026-11-01', 130, 104)],
  } }
  check('차트: 기간 최고가 = 그 창 봉의 고가(3개월 일봉 · 1년 주봉 최근 53 · 5년 월봉) — 긴 기간의 최고가 짧은 기간보다 낮지 않다',
    SC.holdingHigh(hsrc, '3M').v === 130 && SC.holdingHigh(hsrc, '1Y').v === 130 && SC.holdingHigh(hsrc, '5Y').v === 300 && SC.holdingHigh({}, '1Y') === null)
  // 상장한 지 얼마 안 된 종목 — 월봉에 초기 고점이 없어도 주봉의 고점을 5년 최고로 잡는다(스페이스X 실측: 월봉 최고 176.42 · 주봉 최고 225.64)
  check('차트: 긴 기간은 짧은 기간의 봉도 함께 본다 — 월봉에 빠진 고점을 주봉에서',
    SC.holdingHigh({ ohlcCharts: { '1D': [bar('2026-11-27', 150, 133)], '1W': [bar('2026-06-15', 225.64, 185), bar('2026-11-23', 150, 133)], '1M': [bar('2026-07-01', 176.42, 160)] } }, '5Y').v === 225.64)
  check('차트: 최고 대비 = 지금 ÷ 최고가 − 1(104 ÷ 130 = −20%) · 지금이 최고면 0 · 지금이 최고가보다 높게 나오면(자료 어긋남) null',
    Math.abs(SC.fromHighPct(104, 130) + 20) < 1e-9 && SC.fromHighPct(130, 130) === 0 && SC.fromHighPct(140, 130) === null && SC.fromHighPct(null, 130) === null)
  check('차트: 자료가 없으면 빈 선(지어내지 않는다)', SC.holdingSeries('US', null, '1Y').pts.length === 0 && SC.coinSeries(undefined, '3M').length === 0 && SC.holdingSeries('CRYPTO', { charts: {}, ohlcCharts: {} }, '3M').pts.length === 0)
}

// ── 위기 신호등(2026-11-21) — 설비투자÷번 돈 순수 계산 · 등 7개 조립 · 종합 규칙 · 못 가져온 등은 초록이 아니다 ──
{
  const q = (date, ocfM, capexM) => ({ date, ocfM, capexM })
  // 2026-11-21 야후 실측값(백만 달러) — 수업 영상 EP55 화면의 10-Q 숫자와 같다(네 회사 115% · 1년 전 61%). 아마존은 2026-06 분기가 야후에 없다
  const real = [
    { ticker: 'AMZN', name: 'Amazon(AWS)', rows: [q('2025-06-30', 32515, 32183), q('2025-09-30', 35525, 35095), q('2025-12-31', 54459, 39522), q('2026-03-31', 26032, 44203), q('2026-09-30', 42422, 77259)] },
    { ticker: 'GOOGL', name: 'Alphabet', rows: [q('2026-09-30', 42290, 51355), q('2025-09-30', 48414, 23953), q('2026-06-30', 39069, 44924)] },   // 순서가 섞여 와도 날짜로 정렬한다
    { ticker: 'MSFT', name: 'Microsoft', rows: [q('2025-09-30', 45057, 19394), q('2026-09-30', 58000, 39367)] },
    { ticker: 'META', name: 'Meta', rows: [q('2025-09-30', 29999, 18829), q('2026-09-30', 32785, 33942)] },
  ]
  const four = CX.capexCashOf(real, '2026-11-21T00:00:00Z')
  const ratioOf = t => four.companies.find(c => c.ticker === t)?.ratioPct
  check('설비투자: 네 회사 합계 201,923 ÷ 175,497 = 115.1% · 1년 전 같은 분기 61.2%', four.capexM === 201923 && four.ocfM === 175497 && four.ratioPct === 115.1 && four.prev.ratioPct === 61.2 && four.prev.count === 4 && four.latestDate === '2026-09-30')
  check('설비투자: 회사별 — 아마존 182.1 · 알파벳 121.4 · 메타 103.5 · 마이크로소프트 67.9', ratioOf('AMZN') === 182.1 && ratioOf('GOOGL') === 121.4 && ratioOf('META') === 103.5 && ratioOf('MSFT') === 67.9)
  check('설비투자: 1년 전 분기는 날짜로 찾는다(분기가 빠져 있어도 2025-09-30) · 없으면 null', four.companies[0].prevDate === '2025-09-30' && CX.capexCashOf([{ ticker: 'A', name: 'A', rows: [q('2026-09-30', 100, 40), q('2026-06-30', 100, 30)] }]).prev === null)
  const withOrcl = CX.capexCashOf([...real, { ticker: 'ORCL', name: 'Oracle', rows: [q('2025-08-31', 8140, 8502), q('2026-08-31', 23103, 28499)] }, { ticker: 'OLD', name: 'Old', rows: [q('2026-03-31', 999, 1)] }])
  check('설비투자: 분기 끝이 한 달 다른 회사는 넣고(오라클 8월) · 넉 달 넘게 늦은 회사는 뺀다(전체 6 · 합계 5)', withOrcl.count === 5 && withOrcl.total === 6 && withOrcl.ratioPct === 116 && withOrcl.prev.ratioPct === 63.3 && withOrcl.prev.count === 5)
  check('설비투자: 자료 없음 = null · 번 돈 0 이하 회사는 비율을 세지 않는다 · 상식 밖 합계는 버린다(단위 사고)', CX.capexCashOf([]) === null && CX.capexCashOf([{ ticker: 'A', name: 'A', rows: [] }]) === null
    && CX.capexCashOf([{ ticker: 'A', name: 'A', rows: [q('2026-09-30', -5, 10)] }, { ticker: 'B', name: 'B', rows: [q('2026-09-30', 100, 30)] }]).companies[0].ratioPct === null
    && CX.capexCashOf([{ ticker: 'A', name: 'A', rows: [q('2026-09-30', 1, 1000)] }]) === null)

  // ── 빚 판정 SSOT · 미국 신용잔고(FINRA) — zip 풀기 · 시트 읽기 · 한국 빚투 레이더와 같은 잣대 ──
  check('빚 판정: 비율 80 자리↑ 위험 · 65 자리↑ 이면서 잔고 90 자리↑ 도 위험 · 60 자리↑ 주의 · 그 밖 안정', LV.leverageLevel(80, 0) === 'danger' && LV.leverageLevel(79, 0) === 'caution' && LV.leverageLevel(65, 90) === 'danger' && LV.leverageLevel(65, 89) === 'caution' && LV.leverageLevel(60, 0) === 'caution' && LV.leverageLevel(59, 100) === 'stable' && LV.percentileOf([1, 2, 3, 4], 2) === 50)
  const zlib = require('node:zlib')
  const mkZip = files => {
    const locals = [], centrals = []; let off = 0
    for (const f of files) {
      const name = Buffer.from(f.name), raw = Buffer.from(f.data), comp = f.deflate ? zlib.deflateRawSync(raw) : raw
      const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(f.deflate ? 8 : 0, 8); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(name.length, 26)
      const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(f.deflate ? 8 : 0, 10); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(off, 42)
      locals.push(lh, name, comp); centrals.push(ch, name); off += 30 + name.length + comp.length
    }
    const cd = Buffer.concat(centrals), eocd = Buffer.alloc(22)
    eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(files.length, 8); eocd.writeUInt16LE(files.length, 10); eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(off, 16)
    return Buffer.concat([...locals, cd, eocd])
  }
  const ssXml = `<sst><si><t>Year-Month</t></si><si><t>Debit Balances in Customers' Securities Margin Accounts</t></si><si><t>Free Credit Balances in Customers' Cash Accounts</t></si><si><t>Free Credit Balances in Customers' Securities Margin Accounts</t></si><si><t>2026-10</t></si><si><t>2026-09</t></si><si><t>1997-01</t></si></sst>`
  const shXml = `<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row><row r="2"><c r="A2" s="1" t="s"><v>4</v></c><c r="B2" s="2"><v>1448360</v></c><c r="C2"><v>210290</v></c><c r="D2"><v>212890</v></c></row><row r="3"><c r="A3" t="s"><v>5</v></c><c r="B3"><v>1480054</v></c><c r="C3"><v>215328</v></c><c r="D3"><v>218581</v></c></row><row r="4"><c r="A4" t="s"><v>6</v></c><c r="B4"><v>103337</v></c><c r="C4"><v>68856</v></c><c r="D4" s="2"/></row></sheetData></worksheet>`
  const zipBuf = mkZip([{ name: 'xl/sharedStrings.xml', data: ssXml, deflate: true }, { name: 'xl/worksheets/sheet1.xml', data: shXml, deflate: false }])
  check('미국 신용잔고: zip 에서 두 조각을 푼다(deflate · 저장) · 없는 이름·깨진 파일은 null', UM.unzipText(zipBuf, 'xl/sharedStrings.xml') === ssXml && UM.unzipText(zipBuf, 'xl/worksheets/sheet1.xml') === shXml && UM.unzipText(zipBuf, 'nope.xml') === null && UM.unzipText(Buffer.from('not a zip'), 'x') === null)
  const sheetRows = UM.parseMarginSheet(ssXml, shXml)
  check('미국 신용잔고: 시트 → 월별 줄(오름차순) · 빈 칸은 null · 2026-10 = 1,448,360', sheetRows.length === 3 && sheetRows[0].ym === '1997-01' && sheetRows[0].marginM === null && sheetRows[2].ym === '2026-10' && sheetRows[2].debitM === 1448360 && sheetRows[2].cashM === 210290 && sheetRows[2].marginM === 212890)
  check('미국 신용잔고: 열 제목이 다르면 통째로 버린다(다른 표를 읽어 그럴듯한 숫자를 내지 않는다)', UM.parseMarginSheet(ssXml.replace('Debit Balances', 'Something Else'), shXml).length === 0 && UM.parseMarginSheet('', '').length === 0)
  const ymAt = i => `${2022 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}`
  const months = (n, debitOf) => Array.from({ length: n }, (_, i) => ({ ym: ymAt(i), debitM: debitOf(i), cashM: 300, marginM: 200 }))
  const up = UM.usMarginOf(months(60, i => 1000 + i * 10), '2026-11-22T00:00:00Z')
  check('미국 신용잔고: 계속 쌓이면 위험 — 비율·잔고 모두 맨 위 자리 · 지금이 최고 · 1년 전 대비 +8.2% · 창 39개월', up.level === 'danger' && up.ratioPercentile === 100 && up.marginPercentile === 100 && up.peak.ym === up.ym && up.fromPeakPct === 0 && up.yoyPct === 8.2 && up.windowMonths === 39 && up.ym === '2026-12' && up.ratioPct === 318 && up.freeM === 500)
  check('미국 신용잔고: 같은 규칙의 과거 — 창을 채운 22개월을 세고 전부 위험 · 시작 2025-03', up.baseRate.months === 22 && up.baseRate.danger === 22 && up.baseRate.since === '2025-03' && up.historyFrom === '2022-01')
  const down = UM.usMarginOf(months(60, i => 2000 - i * 10))
  check('미국 신용잔고: 계속 줄면 안정 — 맨 아래 자리 · 최고는 첫 달 · 최고 대비 −29.5%', down.level === 'stable' && down.ratioPercentile === 3 && down.peak.ym === '2022-01' && down.fromPeakPct === -29.5)
  const full = months(60, i => 1000 + i * 10)
  check('미국 신용잔고: 창을 못 채우거나 · 창 안에 빠진 달이 있거나 · 예탁금 칸이 비면 null(지어내지 않는다)', UM.usMarginOf(months(38, i => 1000 + i)) === null && UM.usMarginOf(full.filter((_, i) => i !== 50)) === null && UM.usMarginOf(full.map((m, i) => i === 45 ? { ...m, marginM: null } : m)) === null && UM.usMarginOf([]) === null)
  check('미국 신용잔고: 옛 구간에 빈 칸·빠진 달이 있어도 최근 창이 온전하면 판정한다(과거 집계에서만 빠진다)', (() => { const o = UM.usMarginOf(full.map((m, i) => i === 5 ? { ...m, marginM: null } : m).filter((_, i) => i !== 10)); return o?.level === 'danger' && o.baseRate.months === 11 })())

  // ── 야데니 모델(연준 모델) · VIX 긴 이력 ──
  const fm = FM.fedModelOf({ fwdPe: 17.1, fwdDate: '2026-11-20', y10: 5.04, y10Date: '2026-11-19' })
  check('야데니 모델: 예상이익 수익률 100÷17.1 = 5.85% · 국채 5.04% → +0.81%p · 제값 PER 19.8배 · 지금은 13.8% 낮다 · 싼 쪽', fm.eyPct === 5.85 && fm.gapPp === 0.81 && fm.fairPe === 19.8 && fm.vsFairPct === -13.8 && fm.cheap === true)
  check('야데니 모델: 금리가 예상이익 수익률보다 높으면 비싼 쪽 · 같으면 싼 쪽(정의 그대로) · 상식 밖·날짜 없음은 null', FM.fedModelOf({ fwdPe: 25, fwdDate: '2026-11-20', y10: 5, y10Date: '2026-11-19' }).cheap === false && FM.fedModelOf({ fwdPe: 20, fwdDate: '2026-11-20', y10: 5, y10Date: '2026-11-19' }).cheap === true
    && FM.fedModelOf({ fwdPe: 200, fwdDate: '2026-11-20', y10: 5, y10Date: '2026-11-19' }) === null && FM.fedModelOf({ fwdPe: 17, fwdDate: '2026-11-20', y10: 0, y10Date: '2026-11-19' }) === null && FM.fedModelOf({ fwdPe: 17, fwdDate: null, y10: 5, y10Date: '2026-11-19' }) === null)
  const vDay = (i, v) => ({ date: new Date(Date.UTC(2020, 0, 1) + i * 86_400_000).toISOString().slice(0, 10), v })
  const vRaw = Array.from({ length: 1500 }, (_, i) => vDay(i, i === 700 ? 80 : 10 + (i % 20)))
  const vh = VX.vixHistoryOf(vRaw, '2026-11-22T00:00:00Z', 'test')
  check('VIX: 지금보다 높거나 같았던 날의 비율 · 가운데 값 · 해마다 최고 큰 순 3개(서로 다른 해) · 첫날·개수', vh.last.v === 29 && vh.higherPct === 5.1 && vh.median === 20 && vh.peaks[0].v === 80 && vh.peaks[0].date === '2021-12-01' && new Set(vh.peaks.map(p => p.date.slice(0, 4))).size === vh.peaks.length && vh.since === '2020-01-01' && vh.days === 1500)
  check('VIX: 차트 세 벌 — 1년 = 하루 종가 · 5년 = 주마다 최고 · 1990년부터 = 달마다 최고(급등이 묻히지 않는다)', vh.series['1Y'].length === 366 && vh.series['5Y'].length < 220 && vh.series.ALL.some(p => p.v === 80) && vh.series.ALL.length === 50 && vh.series['5Y'].some(p => p.v === 80))
  check('VIX: 1,000일 미만이거나 상식 밖 값(5 미만 · 150 초과)이 섞이면 null', VX.vixHistoryOf(vRaw.slice(0, 900)) === null && VX.vixHistoryOf([...vRaw, vDay(1500, 400)]) === null && VX.vixHistoryOf([...vRaw, vDay(1500, 2)]) === null)
  const fr = [{ date: '2026-11-18', v: 24.56 }, { date: '2026-11-19', v: 28.44 }]
  check('VIX: FRED 뒤에 야후 새 날짜만 잇는다 · 겹치는 날 값이 다르면 야후를 버린다', VX.joinVix(fr, [{ date: '2026-11-19', v: 28.44 }, { date: '2026-11-20', v: 35.89 }]).added === 1 && VX.joinVix(fr, [{ date: '2026-11-19', v: 28.44 }, { date: '2026-11-20', v: 35.89 }]).days[2].v === 35.89
    && VX.joinVix(fr, [{ date: '2026-11-19', v: 30 }, { date: '2026-11-20', v: 35.89 }]).added === 0 && VX.joinVix([], [{ date: '2026-11-20', v: 35 }]).days.length === 0)
  const ny = (s) => Date.parse(s)
  check('VIX: 뉴욕 장 마감(16:30) 전이면 오늘 봉을 뺀다 · 뒤면 둔다', VX.dropOpenDay([{ date: '2026-11-20', v: 30 }, { date: '2026-11-19', v: 28 }], ny('2026-11-20T15:00:00-05:00')).length === 1 && VX.dropOpenDay([{ date: '2026-11-20', v: 30 }], ny('2026-11-20T17:00:00-05:00')).length === 1)
  // ── 바닥 신호 5칸(2026-11-22 영상 반영) — 에피소드 · 애플 선 · 시장 폭 · 예상이익 적립 · 결론 문장 ──
  const cl = (date, c) => ({ date, c })
  const dd = BS.drawdownEpisodes([cl('2020-01-01', 100), cl('2020-01-10', 90), cl('2020-01-20', 101), cl('2020-02-01', 95), cl('2020-03-01', 80), cl('2020-04-01', 102), cl('2020-05-01', 97)])
  check('바닥: 하락 에피소드 = 8% 넘게 빠졌다가 새 고점을 낸 구간만(10% · 20.8%) · 진행 중인 하락은 now', dd.episodes.length === 2 && dd.episodes[0].bottom.date === '2020-01-10' && dd.episodes[1].bottom.date === '2020-03-01' && dd.now.peak.date === '2020-04-01' && dd.now.last.c === 97)
  const ap = [cl('2019-06-01', 200), cl('2020-01-02', 150), cl('2020-03-01', 120)]
  check('바닥: 애플 하락폭 = 그날까지 365일 안 종가 고점 대비(1년 넘은 고점은 안 본다)', BS.appleDrawdown(ap, '2020-03-01') === 40 && BS.appleDrawdown([cl('2018-01-01', 300), ...ap.slice(1)], '2020-03-01') === 20 && BS.appleDrawdown([], '2020-03-01') === null)
  // 실측 모양: 과거 8번 바닥의 애플 하락폭(2026-11-22 야후 재계산) — 최소 10.9 · 가운데 22.1
  const mkPx = () => {
    const spx = [], aapl = []
    const ep = [['2018-01-26', '2018-02-08', 13.4], ['2018-09-20', '2018-12-24', 36.7], ['2020-02-19', '2020-03-23', 31.4], ['2020-09-02', '2020-09-23', 20.2], ['2022-01-03', '2022-10-12', 24], ['2024-07-16', '2024-08-05', 10.9], ['2025-02-19', '2025-04-08', 33.4], ['2026-01-27', '2026-03-30', 13.8]]
    let lvl = 1000
    for (const [pk, bt, a] of ep) { lvl *= 1.2; spx.push(cl(pk, lvl), cl(bt, lvl * 0.85)); aapl.push(cl(pk, 100), cl(bt, 100 * (1 - a / 100))) }
    spx.unshift(cl('2017-06-01', 900)); aapl.unshift(cl('2017-06-01', 90))
    spx.push(cl('2026-10-06', lvl * 1.2), cl('2026-11-20', lvl * 1.2 * 0.884)); aapl.push(cl('2026-10-06', 100), cl('2026-11-20', 96.2))
    return { spx, aapl }
  }
  const px = mkPx()
  const bInp = { mood: { source: 'cnn', rating: 'extreme fear', partyScore: 10, asOf: '2026-11-22T00:00:00Z' }, vix: { last: { date: '2026-11-20', v: 35.89 }, higherPct: 3.5, since: '1990-01-02', analog: { n: 145, episodes: 30, lowerPct: 75.9, median: 32.19, band: 2, horizon: 10 } },
    spx: px.spx, aapl: px.aapl, breadth: { pctAbove50: 39.1, n: 468, date: '2026-11-20' }, epsHist: [{ date: '2026-11-20', eps: 404.1 }], sahm: { v: 0, date: '2026-10-01', triggered: false }, since: '2018-01-01' }
  const bs = BS.buildBottomSignals(bInp)
  const B = k => bs.items.find(i => i.key === k)
  check('바닥: 다섯 칸 · 공포만 반등 신호 · 지금 값 → 공포 켜짐 · 애플 꺼짐(3.8%) · 시장 폭 반쯤(39.1%) · 이익 전망 적립 중 · 침체 꺼짐', bs.items.map(i => `${i.key}:${i.state}`).join(',') === 'fear:on,apple:off,breadth:half,eps:none,recession:off' && bs.items.filter(i => i.kind === '반등').length === 1 && B('eps').stateKo === '적립 중')
  check('바닥: 결론 = 반등 켜짐 · 바닥 3칸 중 0칸 · 1칸 반쯤 → "첫 반등으로 읽어야"', bs.headline === '반등 신호(공포)는 켜졌고, 바닥 신호는 3칸 중 0칸 켜짐 · 1칸 반쯤이에요. 반등이 와도 바닥 확인이 아니라 첫 반등으로 읽어야 해요.' && bs.bottomMeasured === 3 && bs.bottomTotal === 4)
  check('바닥: 애플 선은 과거 바닥에서 뽑는다(최소 10.9 · 가운데 22.1 · 8번 = 일화 표기) · 지금 −11.6% · 45일째', /최소 −10\.9% · 가운데 −22\.1%/.test(B('apple').rows[1].value) && /일화/.test(B('apple').rows[1].note) && bs.episodes.length === 8 && bs.now.ddPct === 11.6 && bs.now.days === 45)
  const bsWith = over => BS.buildBottomSignals({ ...bInp, ...over })
  check('바닥: 애플 가운데 값 이상 켜짐 · 최소 이상 반쯤 · 시장 폭 20 아래 켜짐 · 40 이상 꺼짐', bsWith({ aapl: [...px.aapl.slice(0, -1), cl('2026-11-20', 77)] }).items[1].state === 'on' && bsWith({ aapl: [...px.aapl.slice(0, -1), cl('2026-11-20', 88)] }).items[1].state === 'half'
    && bsWith({ breadth: { pctAbove50: 19.9 } }).items[2].state === 'on' && bsWith({ breadth: { pctAbove50: 40 } }).items[2].state === 'off' && bsWith({ breadth: null }).items[2].state === 'none')
  check('바닥: 이익 전망 — 25일 넘게 전 값보다 줄면 켜짐 · 늘면 꺼짐 · 비교할 주가 없으면 적립 중', bsWith({ epsHist: [{ date: '2026-10-23', eps: 410 }, { date: '2026-11-20', eps: 404.1 }] }).items[3].state === 'on' && bsWith({ epsHist: [{ date: '2026-10-23', eps: 400 }, { date: '2026-11-20', eps: 404.1 }] }).items[3].state === 'off' && bsWith({ epsHist: [{ date: '2026-11-13', eps: 410 }, { date: '2026-11-20', eps: 404.1 }] }).items[3].state === 'none')
  check('바닥: 공포 — CNN 구간 그대로(공포 반쯤 · 중립 꺼짐 · CNN 아니면 못 잼) · 반등이 꺼지면 "첫 반등" 말을 하지 않는다', bsWith({ mood: { ...bInp.mood, rating: 'fear' } }).items[0].state === 'half' && bsWith({ mood: { ...bInp.mood, rating: 'neutral' } }).items[0].state === 'off' && bsWith({ mood: { ...bInp.mood, source: 'calc' } }).items[0].state === 'none' && !/첫 반등/.test(bsWith({ mood: { ...bInp.mood, rating: 'neutral' } }).headline))
  check('바닥: 침체 켜지면 켜짐 · VIX 비슷했던 날은 서로 다른 일 수를 함께', bsWith({ sahm: { v: 0.6, date: '2026-10-01', triggered: true } }).items[4].state === 'on' && /서로 다른 일은 30번뿐/.test(B('fear').rows[2].note) && B('fear').rows[2].value === '75.9%가 더 낮아짐')
  const bTexts = bs.items.flatMap(i => [i.line, i.rule, i.stateKo, ...i.rows.flatMap(r => [r.label, r.value, r.note ?? 'x'])]).concat(bs.headline)
  check('바닥: 문장 — 쌍점으로 끝나지 않는다 · 사라/팔라는 말이 없다', bTexts.every(t => !/:\s*$/.test(t) && !/(매수하세요|매도하세요|사세요|파세요|팔아야|사야 해)/.test(t)))
  const vA = VX.vixAnalogOf([...Array.from({ length: 30 }, (_, i) => ({ date: `d${i}`, v: i < 12 ? 36 : 20 })), { date: 'z', v: 36 }], 2, 10)
  check('VIX 비슷했던 날: ±2 안의 날 · 10거래일 뒤 더 낮아진 비율 · 이어진 날은 한 번의 일로', vA.n === 12 && vA.episodes === 1 && vA.lowerPct === 83.3 && vA.median === 20)
  const rules = { flatPp: 0.25, redDays: 20, historyMinDays: 10, sahmPp: 0.5, hyWarn: 3.4, hyBad: 5, hySpike: 0.5, capexRed: 100, capexYellow: 50, levDanger: LV.LEV_DANGER_PCTL, levCaution: LV.LEV_CAUTION_PCTL, levComboRatio: LV.LEV_COMBO_RATIO_PCTL, levComboMargin: LV.LEV_COMBO_MARGIN_PCTL, usWindowM: UM.US_MARGIN_WINDOW_M }
  const curve = { alert: 'none', spreads: [{ key: 't10y2y', value: 0.29, date: '2026-11-20', invertedDays: 0, chg3m: -0.21 }, { key: 't10y3m', value: 0.6, date: '2026-11-20', invertedDays: 0, chg3m: -0.22 }],
    sahm: { v: 0, date: '2026-10-01', triggered: false },
    history: [{ from: '1978-08-18', leadMonths: 17, outcome: 'recession' }, { from: '2022-07-05', leadMonths: null, outcome: 'false_alarm' }, { from: '2025-02-26', leadMonths: null, outcome: 'too_soon' }],
    leadSummary: { medianMonths: 14, minMonths: 0, maxMonths: 34 }, series: [{ date: '2026-11-19', s2: 0.3, s3m: 0.62 }, { date: '2026-11-20', s2: 0.29, s3m: 0.6 }, { date: 'bad', s2: 1 }] }
  const liquidity = { gauges: [{ key: 'hy', value: '3.52%p', sub: '4주 +0.12%p', tone: 'warn', date: '2026-11-19' }, { key: 'rate', value: '3.88% · 인상', sub: '다음 FOMC 12월', tone: 'warn' }] }
  const radar = { alertLevel: 'danger', dangerCount: 3, asOf: '2026-11-21T05:00:00.000Z', metrics: [
    { key: 'cape', label: 'Shiller CAPE', value: 36.44, unit: '배', signal: 'danger', norm: '역사평균 ≈ 17배' }, { key: 'buffett', label: '버핏 지표', value: 251.6, unit: '%', signal: 'danger' },
    { key: 'pe', label: 'S&P 500 선행 PER', value: 17.1, unit: '배', signal: 'safe' }, { key: 'erp', label: '주식 위험 프리미엄', value: -0.79, unit: '%p', signal: 'danger' }] }
  // 2026-11-22 FINRA 실측(백만 달러) — 2026-10 잔고 1,448,360 · 예탁금 423,180 · 최고 2026-06 1,502,072 · 1년 전 1,183,654
  const usMargin = { asOf: '2026-11-22T00:00:00.000Z', ym: '2026-10', debitM: 1448360, freeM: 423180, ratioPct: 342, ratioPercentile: 100, marginPercentile: 92, level: 'danger', windowMonths: 39, peak: { ym: '2026-06', debitM: 1502072 }, fromPeakPct: -3.6, yoyPct: 22.4, baseRate: { months: 163, danger: 107, since: '2013-04' }, historyFrom: '1997-01' }
  const leverage = { current: { date: '2026-11-18', level: 'stable', ratio: 30.7, margin: 258612, margin20dChgPct: -13.4, ratioPercentile: 30 }, misu: { current: { date: '2026-11-19', forcedPct: 1.2, forcedPctPercentile: 80 }, series: new Array(732).fill(0) }, series: new Array(800).fill(0) }
  const mood = { source: 'cnn', partyScore: 10, rating: 'extreme fear', prevClose: 18.7, prev1Week: 37.4, vix: 35.89, asOf: '2026-11-21T05:00:00.000Z' }
  const base = { now: '2026-11-21T05:10:00.000Z', curve, liquidity, radar, usMargin, fedModel: fm, vix: vh, leverage, mood, capex: four, rules }
  const build = over => CS.buildCrisisSignal({ ...base, ...over })
  const colorOf = (s, k) => s.lights.find(l => l.key === k).color
  const sig = build({})
  const L = k => sig.lights.find(l => l.key === k)
  check('신호등: 등 9개 — 돈줄 3(금리차·기업 돈줄·일자리) · 거품 6(주식 값·야데니 모델·미국 빚·한국 빚·설비투자·심리) · 미국 빚이 한국 빚보다 먼저', sig.lights.map(l => l.key).join(',') === 'curve,credit,jobs,value,yardeni,usdebt,debt,capex,mood' && sig.lights.filter(l => l.group === 'money').length === 3 && sig.total === 9 && sig.measured === 9)
  check('신호등: 실측값 → 금리차 초록 · 돈줄 노랑 · 일자리 초록 · 값 빨강 · 야데니 초록 · 미국 빚 빨강 · 한국 빚 노랑(반대매매) · 설비투자 빨강 · 심리 빨강', sig.lights.map(l => l.color).join(',') === 'green,yellow,green,red,green,red,yellow,red,red')
  check('신호등: 종합은 개수 — 빨강 4 · 노랑 2 · 초록 3 → 빨강', sig.counts.red === 4 && sig.counts.yellow === 2 && sig.counts.green === 3 && sig.overall.color === 'red' && sig.overall.headline === '빨강 4 · 노랑 2 · 초록 3' && sig.overall.todo.length === 3)
  const calmMood = { ...mood, partyScore: 50, rating: 'neutral' }
  const cheap = { ...four, ratioPct: 40 }
  const calmUs = { ...usMargin, level: 'stable' }
  const twoRed = build({ mood: calmMood, usMargin: calmUs }), noRedManyYellow = build({ mood: { ...mood, rating: 'fear' }, capex: { ...four, ratioPct: 60 }, radar: { ...radar, alertLevel: 'caution' }, usMargin: { ...usMargin, level: 'caution' } })
  const calm = build({ mood: calmMood, capex: cheap, radar: { ...radar, alertLevel: 'safe' }, usMargin: calmUs })
  check('신호등: 종합 경계 — 빨강 3 = 빨강 · 빨강 2 = 노랑 · 빨강 0·노랑 6 = 노랑 · 빨강 0·노랑 2 = 초록', build({ mood: calmMood }).counts.red === 3 && build({ mood: calmMood }).overall.color === 'red' && twoRed.counts.red === 2 && twoRed.overall.color === 'yellow' && noRedManyYellow.counts.red === 0 && noRedManyYellow.counts.yellow === 6 && noRedManyYellow.overall.color === 'yellow' && calm.counts.red === 0 && calm.counts.yellow === 2 && calm.overall.color === 'green')
  const blank = build({ curve: null, liquidity: null, radar: null, leverage: null, usMargin: null })
  check('신호등: 못 가져온 등은 초록이 아니라 모름 · 잰 등이 4개 미만이면 종합을 쉰다(할 일 없음)', blank.counts.none === 6 && blank.measured === 3 && blank.overall.color === 'none' && blank.overall.todo.length === 0 && /모름 6/.test(blank.overall.headline))
  check('신호등: 금리차 — watch·brief 노랑 · red 빨강 · 역전 일수는 두 금리차 중 긴 쪽', colorOf(build({ curve: { ...curve, alert: 'watch' } }), 'curve') === 'yellow' && colorOf(build({ curve: { ...curve, alert: 'brief' } }), 'curve') === 'yellow'
    && (() => { const l = build({ curve: { ...curve, alert: 'red', spreads: [{ ...curve.spreads[0], value: -0.3, invertedDays: 25 }, { ...curve.spreads[1], value: -0.1, invertedDays: 31 }] } }).lights[0]; return l.color === 'red' && l.state === '역전 31거래일째' })()
    && colorOf(build({ curve: { ...curve, alert: 'weird' } }), 'curve') === 'none')
  check('신호등: 금리차 날짜·줄 — 기준일 2026-11-20 · 석 달 전보다 좁아졌다는 말 · 값에 부호', L('curve').date === '2026-11-20' && /좁아졌어요/.test(L('curve').line) && L('curve').rows[0].value === '+0.29%p' && L('curve').rows[0].note === '석 달 전보다 −0.21%p')
  check('신호등: 일자리 — 삼의 법칙이 켜지면 빨강(노랑 없음) · 기준월', colorOf(build({ curve: { ...curve, sahm: { v: 0.53, date: '2026-10-01', triggered: true } } }), 'jobs') === 'red' && L('jobs').date === '2026-10' && L('jobs').dateKind === '기준월')
  check('신호등: 기업 돈줄 — tone 그대로(bad 빨강) · 기준일은 하이일드 행의 날짜 · 금리 방향은 곁에만', colorOf(build({ liquidity: { gauges: [{ key: 'hy', value: '5.6%p', tone: 'bad' }] } }), 'credit') === 'red' && L('credit').date === '2026-11-19' && L('credit').rows.length === 2 && colorOf(build({ liquidity: { gauges: [{ key: 'rate', value: 'x', tone: 'bad' }] } }), 'credit') === 'none')
  check('신호등: 주식 값 — 위기 레이더 판정 그대로 · 초록인 자 이름을 말한다 · 값 있는 자가 3개 미만이면 모름', /4개 중 3개가 빨강/.test(L('value').line) && /예상이익 배수\(선행 PER\)만 초록/.test(L('value').line) && colorOf(build({ radar: { ...radar, metrics: radar.metrics.slice(0, 2) } }), 'value') === 'none' && L('value').dateKind === '계산일' && L('value').rows[3].value === '−0.79%p' && L('value').rows[0].value === '36.44배')
  const us = L('usdebt')
  check('신호등: 미국 빚 — FINRA 판정 그대로(위험 빨강 · 주의 노랑 · 안정 초록) · 기준월 · 못 읽은 모양이면 모름', us.color === 'red' && us.date === '2026-10' && us.dateKind === '기준월' && colorOf(build({ usMargin: { ...usMargin, level: 'caution' } }), 'usdebt') === 'yellow' && colorOf(build({ usMargin: calmUs }), 'usdebt') === 'green' && colorOf(build({ usMargin: { ...usMargin, ym: '2026' } }), 'usdebt') === 'none' && colorOf(build({ usMargin: { ...usMargin, level: 'x' } }), 'usdebt') === 'none')
  check('신호등: 미국 빚 줄 — $1.45조 달러 · 맡겨 둔 돈의 3.4배 · 최고(2026.6)보다 3.6% 적다 · 1년 전보다 +22.4%', /빌린 돈이 1\.45조 달러예요/.test(us.line) && !us.line.includes('$') && /3\.4배/.test(us.line) && /2026\.6보다는 3\.6% 적어요/.test(us.line) && us.rows[0].value === '$1.45조' && us.rows[0].note === '1년 전 같은 달보다 +22.4%' && us.rows[1].value === '$1.50조' && /−3\.6%/.test(us.rows[1].note) && us.rows[2].value === '342%')
  check('신호등: 미국 빚 — 과거에 빨강이었던 달 수를 함께 적는다(빨강이 곧 하락이라는 뜻이 아님) · 규칙 문장의 숫자는 상수에서', us.rows[3].value === '163개월 중 107개월이 빨강' && /2013\.4부터/.test(us.rows[3].note) && /39개월/.test(us.rule) && /80% 자리/.test(us.rule) && /60% 자리/.test(us.rule) && /지금이 기록상 가장 많아요/.test(build({ usMargin: { ...usMargin, peak: { ym: '2026-10', debitM: 1448360 }, fromPeakPct: 0 } }).lights.find(l => l.key === 'usdebt').line))
  // 원천 장애(2026-11-28 multpl.com) — 못 잰 자는 줄에서 빠지고(3개면 판정 유지), 대신 쓴 값은 그 사실이 줄에 붙는다
  const outage = build({ radar: { ...radar, metrics: [{ ...radar.metrics[0], value: null, signal: 'caution' }, radar.metrics[1], radar.metrics[2], { ...radar.metrics[3], staleNote: 'multpl.com 접속 불가 — 이익수익률을 FactSet 후행 PER 22.9배(2026-11-20)로 대신 계산' }] } }).lights.find(l => l.key === 'value')
  check('신호등: 주식 값 — 원천 장애로 한 자를 못 재도 남은 3개로 판정(모름 아님) · 대신 쓴 값은 그 사실을 줄에 적는다', outage.color === 'red' && outage.rows.length === 3 && /3개 중/.test(outage.line) && /⚠️ multpl\.com 접속 불가/.test(outage.rows[2].note))
  const yd = L('yardeni')
  check('신호등: 야데니 모델 — 싸면 초록 · 비싸면 빨강(노랑 없음) · 기준일은 둘 중 오래된 날 · 지난 이익(ERP −0.79)과 반대 말을 하면 그 사실을 함께', yd.color === 'green' && yd.date === '2026-11-19' && /5\.85%가 10년 국채 5\.04%보다 \+0\.81%p 높아요/.test(yd.line) && /예상이익을 믿으면 싸고, 지난 이익으로 재면 비싸요/.test(yd.line) && yd.rows[3].value === '19.8배' && /13\.8% 낮아요/.test(yd.rows[3].note)
    && colorOf(build({ fedModel: FM.fedModelOf({ fwdPe: 25, fwdDate: '2026-11-20', y10: 5, y10Date: '2026-11-19' }) }), 'yardeni') === 'red' && colorOf(build({ fedModel: null }), 'yardeni') === 'none')
  const vixRow = L('mood').rows.find(r => r.label.startsWith('VIX'))
  check('신호등: 심리 등의 VIX 는 차트와 같은 값·날짜(CNN 응답의 vix 를 따로 쓰지 않는다) · VIX 가 없으면 그 줄만 빠진다 · 응답에 차트 자료를 싣는다', vixRow.value === '29.00' && /2024-02-08 종가/.test(vixRow.note) && /5\.1%/.test(vixRow.note) && !build({ vix: null }).lights.find(l => l.key === 'mood').rows.some(r => r.label.startsWith('VIX')) && sig.vix?.series?.ALL?.length === 50 && build({ vix: null }).vix === null)
  const lev = (level, pctl) => colorOf(build({ leverage: { ...leverage, current: { ...leverage.current, level }, misu: { current: { ...leverage.misu.current, forcedPctPercentile: pctl } } } }), 'debt')
  check('신호등: 한국 빚 — 빚투 레이더 판정 그대로 · 초록이어도 반대매매 60 자리 이상이면 노랑(59 는 초록) · 빨강은 그대로', lev('stable', 59) === 'green' && lev('stable', 60) === 'yellow' && lev('caution', 0) === 'yellow' && lev('danger', 0) === 'red' && CS.FORCED_SPIKE_PCTL === 60 && L('debt').name === '한국 빚' && /25\.9조 원/.test(L('debt').line) && /800거래일/.test(L('debt').rows[1].note))
  const cap = pct => colorOf(build({ capex: { ...four, ratioPct: pct } }), 'capex')
  check('신호등: 설비투자 — 100% 초과 빨강(딱 100 은 노랑) · 50% 초과 노랑(딱 50 은 초록) · 3곳 미만이면 모름', cap(100.1) === 'red' && cap(100) === 'yellow' && cap(50.1) === 'yellow' && cap(50) === 'green' && colorOf(build({ capex: { ...four, count: 2 } }), 'capex') === 'none' && /115%/.test(L('capex').line) && /1년 전 같은 분기에는 61%/.test(L('capex').line))
  check('신호등: 설비투자 — 1년 전 비교는 같은 회사 수일 때만 말한다', !/1년 전/.test(build({ capex: { ...four, prev: { ratioPct: 61.2, count: 3 } } }).lights.find(l => l.key === 'capex').line))
  check('신호등: 심리 — CNN 다섯 구간 그대로(양 끝 빨강) · CNN 이 아니거나 모르는 구간이면 모름', ['extreme fear', 'fear', 'neutral', 'greed', 'Extreme Greed'].map(rt => colorOf(build({ mood: { ...mood, rating: rt } }), 'mood')).join(',') === 'red,yellow,green,yellow,red' && colorOf(build({ mood: { ...mood, source: 'calc' } }), 'mood') === 'none' && colorOf(build({ mood: { ...mood, rating: 'panic' } }), 'mood') === 'none')
  check('신호등: 금리차 이력·차트 — 3번 중 침체 1 · 오경보 1 · 1978년부터 · 못 읽는 날짜 줄은 버린다', sig.curveHistory.total === 3 && sig.curveHistory.recession === 1 && sig.curveHistory.falseAlarm === 1 && sig.curveHistory.firstYear === '1978' && sig.curveHistory.medianMonths === 14 && sig.curveSeries.length === 2)
  const texts = [sig, twoRed, calm, blank, noRedManyYellow].flatMap(s => [s.overall.line, s.overall.rule, ...s.overall.todo, ...s.groups.map(g => g.line), ...s.lights.flatMap(l => [l.line, l.what, l.rule, l.state])])
  check('신호등: 문장 — 쌍점으로 끝나지 않는다 · 사라/팔라는 말이 없다 · 빈 문장 없음', texts.every(t => typeof t === 'string' && t.length > 0 && !/:\s*$/.test(t) && !/(매수하세요|매도하세요|사세요|파세요|팔아야|사야 해)/.test(t)))
  check('신호등: 묶음 한 줄 — 돈줄은 빨강 없이 노랑 1(기업 돈줄) · 거품은 빨강 4(미국 빚 포함) · 노랑 1(한국 빚)', sig.groups[0].line === '빨강은 없고 노랑 1개(기업 돈줄)예요.' && /^빨강 4개\(주식 값 · 미국 빚 · 설비투자 · 심리\) · 노랑 1개\(한국 빚\)예요\.$/.test(sig.groups[1].line))
}
// ── 13F 파서(2026-11-28 거장 추가) — 풋 · 콜 · 채권을 주식 줄과 가른다 · 금액 단위를 값으로 판별 · 잘라도 전분기 비교가 안 틀어진다 ──
{
  const row = (o) => `<ns1:infoTable><ns1:nameOfIssuer>${o.n}</ns1:nameOfIssuer><ns1:cusip>${o.c}</ns1:cusip><ns1:value>${o.v}</ns1:value><ns1:shrsOrPrnAmt><ns1:sshPrnamt>${o.s}</ns1:sshPrnamt><ns1:sshPrnamtType>${o.t ?? 'SH'}</ns1:sshPrnamtType></ns1:shrsOrPrnAmt>${o.pc ? `<ns1:putCall>${o.pc}</ns1:putCall>` : ''}</ns1:infoTable>`
  const doc = rows => `<ns1:informationTable>${rows.map(row).join('')}</ns1:informationTable>`
  const t1 = GP.parseInfoTable(doc([
    { n: 'S&amp;P GLOBAL INC', c: 'aaa111', v: 500000, s: 1000 }, { n: 'TESLA INC', c: 'BBB222', v: 300000, s: 1000 },
    { n: 'PALANTIR TECHNOLOGIES INC', c: 'CCC333', v: 900000, s: 5000, pc: 'Put' }, { n: 'PFIZER INC', c: 'DDD444', v: 150000, s: 6000, pc: 'Call' },
    { n: 'SOME CONVERT', c: 'EEE555', v: 70000, s: 80000, t: 'PRN' }, { n: '', c: 'FFF666', v: 1, s: 1 },
  ]))
  check('13F: 접두사 붙은 태그도 읽는다 · 주식 2 + 옵션 2 + 채권 1 = 5줄(이름 없는 줄은 버림) · 이름 디코드 · CUSIP 대문자',
    t1.lines === 5 && t1.stock.length === 2 && t1.opts.length === 2 && t1.bondLines === 1 && t1.bondVal === 70000 && t1.stock[0].name === 'S&P GLOBAL INC' && t1.stock[0].cusip === 'AAA111')
  check('13F: 풋 · 콜은 주식 줄에 섞이지 않는다(대소문자 무시) · 채권 수량은 주식 수로 쓰지 않는다',
    t1.opts.map(o => o.pc).join() === 'put,call' && t1.stock.every(h => !h.pc) && !t1.stock.some(h => h.name === 'SOME CONVERT'))
  check('13F: 달러 원금이면 그대로(주당 금액 가운데 값 400)', t1.scaled === false && t1.stock[0].val === 500000)
  const t2 = GP.parseInfoTable(doc([{ n: 'NATERA INC', c: 'N1', v: 1306335, s: 3160666 }, { n: 'AMAZON COM INC', c: 'N2', v: 192493, s: 772600 }, { n: 'SEAGATE', c: 'N3', v: 315247, s: 341790 }, { n: 'AMAZON COM INC', c: 'N2', v: 110000, s: 440000, pc: 'Call' }]))
  check('13F: 천 달러로 적는 법인(듀케인 — 주당 0.41)은 값으로 알아보고 1,000을 곱한다 · 옵션 줄도 같은 단위로', t2.scaled === true && t2.stock[0].val === 1306335000 && t2.opts[0].val === 110000000, `기준 ${GP.THOUSANDS_BELOW}`)
  // 잘라 내기 — 이번 분기 상위 2종목만 남길 때: C 는 이번에도 있으나 상위 밖(전분기엔 1위) → '전량 매도'로 보이면 안 된다 · D 는 정말 사라짐 → 남아야 한다 · A 는 전분기에도 있었다 → '신규'로 보이면 안 된다
  const H = (cusip, val, pc) => ({ name: cusip, cusip, sh: val, val, ...(pc ? { pc } : {}) })
  const cur = [H('A', 100), H('B', 90), H('C', 10), H('E', 5)], prev = [H('C', 200), H('D', 150), H('A', 1), H('E', 120)]
  const tp = GP.trimPair(cur, prev, 2)
  const keys = a => a.map(h => h.cusip).sort().join('')
  check('13F: 상위만 남겨도 전분기 짝이 맞는다 — 이번 AB · 전분기는 A(짝) + D(진짜 매도)만, C·E(이번에도 보유 · 상위 밖)는 매도로 남기지 않는다',
    keys(tp.cur) === 'AB' && keys(tp.prev) === 'AD' && tp.keptVal === 190)
  check('13F: 상한 안이면 손대지 않는다 · 같은 종목의 풋과 콜은 다른 짝', GP.trimPair(cur, prev, 10).prev.length === 4
    && keys(GP.trimPair([H('X', 9, 'put'), H('X', 8, 'call'), H('Y', 1, 'put')], [H('X', 5, 'call')], 2).prev) === 'X')
  const D = (y, m, d) => Date.UTC(y, m - 1, d)
  check('13F: 신고가 끝났어야 하는 분기말 — 기한(분기말 + 45일)에 7일 더 본다', GP.latestDueQuarter(D(2026, 11, 28)) === '2026-09-30' && GP.latestDueQuarter(D(2026, 11, 20)) === '2026-06-30'
    && GP.latestDueQuarter(D(2026, 11, 21)) === '2026-09-30' && GP.latestDueQuarter(D(2026, 2, 10)) === '2025-09-30' && GP.latestDueQuarter(D(2026, 2, 25)) === '2025-12-31', `${GP.FILING_GRACE_DAYS}일`)
  check('13F: 묵은 신고 — 버리(2025-09 분기) · 오크트리(2026-06 분기)는 묵음 · 9월 분기를 낸 곳은 아님 · 날짜가 없으면 묵음',
    GP.isStaleReport('2025-09-30', D(2026, 11, 28)) && GP.isStaleReport('2026-06-30', D(2026, 11, 28)) && !GP.isStaleReport('2026-09-30', D(2026, 11, 28)) && GP.isStaleReport('', D(2026, 11, 28)))
  const tk = n => GT.issuerToTicker(n)
  check('13F 티커: 법인마다 다른 표기를 같은 회사로 — 튜더식 접미사 · 문장부호 · 꼬리말', tk('Nvidia Corp - US') === 'NVDA' && tk('NVIDIA CORPORATION') === 'NVDA' && tk('Amazon.Com Inc - US') === 'AMZN'
    && tk('Alphabet, Inc. - C Shares') === 'GOOGL' && tk('MASTERCARD INCORPORATED') === 'MA' && tk('NETFLIX INC.') === 'NFLX' && tk('Taiwan Semiconductor Manufacturing Co Ltd - US ADR') === 'TSM' && tk('Goldman Sachs Group Inc/The - US') === 'GS')
  check('13F 티커: 알맹이가 통째로 같을 때만 — 블록(XYZ)과 H&R 블록(HRB)은 다른 회사 · ETF 여럿을 담는 신탁 이름은 비워 둔다 · 모르는 회사는 null',
    tk('Block Inc') === 'XYZ' && tk('BLOCK H & R INC') === 'HRB' && tk('ISHARES TR') === null && tk('ARK ETF TR') === null && tk('Fox Corp') === null && tk('STATE STR SPDR S&P 500 ETF T') === 'SPY' && tk('PERSHING SQUARE INC') === null)
}
// ── 6대 자산 현황판(2026-12-01) — 상관 공식 · 날씨 경계 · 날짜로 찾는 등락 · 주간 지수 · 문장 ──
{
  const up = Array.from({ length: 30 }, (_, i) => i + 1), dn = up.map(x => -x)
  check('상관: 완전히 같이 +1 · 완전히 반대 −1 · 표본 20 미만이면 null · 평평하면 null',
    Math.abs(AC.pearson(up, up) - 1) < 1e-12 && Math.abs(AC.pearson(up, dn) + 1) < 1e-12 && AC.pearson(up.slice(0, 19), up.slice(0, 19)) === null && AC.pearson(up, up.map(() => 5)) === null)
  const m1 = new Map([['2026-01-01', 100], ['2026-01-02', 110], ['2026-01-05', 121], ['2026-01-06', 100]])
  const m2 = new Map([['2026-01-02', 4.0], ['2026-01-05', 4.2], ['2026-01-06', 4.1], ['2026-01-07', 4.3]])
  const cr = AC.commonReturns([m1, m2], 30, [false, true])
  check('상관: 두 계열 모두 있는 날만 · 금리는 차이로(diff) · 창의 시작 · 끝 날짜',
    cr.days === 2 && cr.from === '2026-01-02' && cr.to === '2026-01-06' && Math.abs(cr.returns[0][0] - 0.1) < 1e-12 && Math.abs(cr.returns[1][0] - 0.2) < 1e-9 && Math.abs(cr.returns[1][1] + 0.1) < 1e-9)

  const W = SA.weatherOf
  check('날씨: 실측 값으로 — 채권(3달 −1.2 · 1달 −0.4) 흐림 · 리츠(−1.3 · +1.3) 갬 · 달러(+4.5 · +2.3) 맑음 · 원자재(−6.2 · −12.6) 비',
    W(-1.2, -0.4) === 'flat' && W(-1.3, 1.3) === 'clear' && W(4.5, 2.3) === 'sun' && W(-6.2, -12.6) === 'rain')
  check('날씨: 경계 — 3달 정확히 +2%는 흐림 밖(흐려짐) · 1달 정확히 −1%는 흐림 밖(비) · 값이 없으면 null',
    W(2, -0.5) === 'fade' && W(-1.5, -1) === 'rain' && W(null, 1) === null && W(1, null) === null)
  check('날씨: 주간 지수(아파트)는 흐림 기준을 쓰지 않는다 — 서울(13주 +1.5 · 4주 +0.2)이 시장 기준이면 흐림, 주간이면 맑음',
    W(1.5, 0.2) === 'flat' && W(1.5, 0.2, true) === 'sun')

  // 날짜로 찾는 등락 — 1월 1일 ~ 4월 30일 매일 1%씩(복리) · 그 가운데 3월 1~20일 구멍
  const pts = []
  for (let t = Date.parse('2026-01-01T00:00:00Z'), i = 0; t <= Date.parse('2026-04-30T00:00:00Z'); t += 86400000, i++) {
    const d = new Date(t).toISOString().slice(0, 10)
    if (d >= '2026-03-01' && d <= '2026-03-20') continue
    pts.push({ d, v: 100 * 1.01 ** i })
  }
  check('등락: 날짜로 찾는다 — 30일 전 대비 = 1.01^30 − 1(인덱스로 세면 구멍 때문에 50일이 된다)', SA.retDays(pts, '2026-04-30', 30) === Math.round((1.01 ** 30 - 1) * 1000) / 10)
  check('등락: 시작 날짜가 구멍 안이면(가장 가까운 앞 값이 10일 넘게 전) null — 다른 기간을 재지 않는다', SA.retDays(pts, '2026-04-10', 30) === null && SA.retDays(pts, '2026-04-30', 365) === null)
  check('등락: 기간 4종은 끝 날짜에서 7 · 30 · 91 · 365일 — 1년치가 없으면 1년은 null', (() => { const r = SA.periodReturns(pts); return r.w1 === Math.round((1.01 ** 7 - 1) * 1000) / 10 && r.y1 === null })())

  const wk = Array.from({ length: 60 }, (_, i) => 100 + i)
  const ws = SA.weeklyIndexStats(wk)
  const pc = (a, b) => Math.round((a / b - 1) * 1000) / 10
  check('주간 지수: 52주 = 마지막 vs 53번째 앞(앱 주간 지수 화면과 같은 순번 · 같은 반올림) · 레이스 53점 첫 점 100 · 꼬리 = [13주, 4주]',
    ws.w52 === pc(159, 107) && ws.race.length === 53 && ws.race[0] === 100 && ws.trail.length === 4 && ws.trail[3][0] === pc(159, 146) && ws.trail[3][1] === pc(159, 155))
  check('주간 지수: 창 안에 빠진 주(null)가 있으면 52주 · 레이스 · 꼬리를 만들지 않는다(순번이 밀려 다른 기간이 된다)',
    (() => { const h = [...wk]; h[40] = null; const s = SA.weeklyIndexStats(h); return s.w52 === null && s.race === null && s.trail.length === 0 })())

  check('관계 말: 0.2 · 0.4 · 0.7 경계와 부호', SA.corrWord(0.73) === '강하게 같이' && SA.corrWord(-0.43) === '뚜렷하게 반대로' && SA.corrWord(0.3) === '약하게 같이' && SA.corrWord(-0.09) === '거의 무관' && SA.corrWord(0.2) === '약하게 같이')
  check('교과서 판정: 방향이 맞고 0.4↑ 그대로 · 0.2~0.4 약하게만 · 0.2 미만 안 맞음 · 부호가 반대면 거꾸로 · 값 없으면 null',
    SA.textbookVerdict(-0.92, -1) === '그대로 맞아요' && SA.textbookVerdict(-0.2, -1) === '약하게만 맞아요' && SA.textbookVerdict(0.01, 1) === '요즘은 안 맞아요' && SA.textbookVerdict(0.5, -1) === '요즘은 거꾸로예요' && SA.textbookVerdict(null, 1) === null)
  check('계절 교과서(투자 시계): 봄 주식 · 여름 원자재 · 가을 현금 · 겨울 채권 — 현금은 6대 자산 밖이라 대표 줄이 없다',
    SA.CLOCK.goldilocks.best === 'stock' && SA.CLOCK.inflation.best === 'commodity' && SA.CLOCK.stagflation.best === 'cash' && SA.CLOCK.recession.best === 'bond' && SA.CLOCK_ROW.cash === null)

  // 문장 — 2026-12-01 실측 값으로
  const NM = { stock: '미국 주식', bond: '미국 장기국채', reit: '미국 리츠', apt: '한국 아파트', commodity: '종합 원자재', gold: '금', silver: '은', crypto: '비트코인', dxy: '달러 인덱스', usdkrw: '원/달러' }
  const L = (key, m3, m1, y1, slow) => ({ key, name: NM[key], m3, m1, y1, slow, weather: SA.weatherOf(m3, m1, slow) })
  NM.krstock = '한국 주식'
  const rows = { krstock: L('krstock', -22.7, -7.8, 34.8), stock: L('stock', -4.4, -3, 7.2), bond: L('bond', -1.2, -0.4, -9.6), reit: L('reit', -1.3, 1.3, 4.2), apt: L('apt', 1, 0.2, 3.8, true), commodity: L('commodity', -6.2, -12.6, 27.4), crypto: L('crypto', -21.4, -22.3, -29.5), dxy: L('dxy', 4.5, 2.3, 4.8), usdkrw: L('usdkrw', -3.5, -1, -9.6) }
  const hl = SA.headlineOf(Object.values(rows))
  check('오늘의 한 줄: 맑음 줄과 비 줄의 이름을 데이터에서', hl.startsWith('맑은 곳은 한국 아파트 · 달러 인덱스') && hl.includes('비트코인') && hl.endsWith('쪽은 비가 와요'), hl)
  const hs = SA.buildHints(rows, 'inflation', [{ a: 'stock', b: 'crypto', r: 0.73 }, { a: 'stock', b: 'bond', r: -0.2 }], NM)
  const tag = t => hs.find(h => h.tag === t)?.text ?? ''
  check('힌트: 달러 — 날씨가 다르면 대비 · 1년 원/달러 −9.6%는 "싸졌어요" · 받침 따라 예요/이에요', tag('달러').includes('원/달러)는 비예요') && tag('달러').includes('9.6% 싸졌어요'), tag('달러'))
  check('힌트: 주식 — 한국(코스피)과 미국을 나란히 · 1년도 함께', tag('주식').startsWith('한국 주식(코스피)은 비(3달 −22.7% · 1달 −7.8%), 미국 주식은 비') && tag('주식').includes('둘이 같은 날씨') && tag('주식').includes('1년은 한국 +34.8% · 미국 +7.2%'), tag('주식'))
  check('힌트: 부동산 — 리츠 갬 · 아파트 맑음(13주 · 4주로 적는다)', tag('부동산').includes('미국 리츠는 갬') && tag('부동산').includes('한국 아파트는 맑음(13주 +1.0% · 4주 +0.2%)'), tag('부동산'))
  check('힌트: 계절 — 미국 여름 → 교과서 원자재 · 지금 비라 갈리는 때', tag('계절').includes('여름이라 교과서는 원자재 편') && tag('계절').includes('갈리는 때'), tag('계절'))
  check('힌트: 숫자 뒤 으로/로 — 칠삼(+0.73) 으로 · 영(+0.40) 으로 · 칠(+0.47) 로 · 이(−0.42) 로', SA.roAfterNumber('+0.73') === '으로' && SA.roAfterNumber('+0.40') === '으로' && SA.roAfterNumber('+0.47') === '로' && SA.roAfterNumber('−0.42') === '로')
  check('힌트: 관계 — 가장 강한 짝 · 받침 따라 과/와 · 이/가', tag('관계').startsWith('미국 주식과 비트코인이 요즘 +0.73으로 강하게 같이') && tag('관계').includes('나눠 담은 효과가 작아요'), tag('관계'))
  check('힌트: 사라/팔라 · 예측 어휘가 없다', !hs.some(h => /사세요|파세요|매수하|매도하|오를 것|내릴 것|전망/.test(h.text)))
  check('힌트: 간절기면 계절 1순위를 정하지 않는다 · 값이 빠진 줄의 힌트는 만들지 않는다',
    SA.buildHints({ ...rows, dxy: undefined }, 'shoulder', [], NM).every(h => h.tag !== '달러') && SA.buildHints(rows, 'shoulder', [], NM).find(h => h.tag === '계절').text.includes('간절기'))
}

if (fails) { console.log(`\n❌ ${fails}건 실패`); process.exit(1) }
console.log('\n✅ 전부 통과 (공용 lib 단위)')
