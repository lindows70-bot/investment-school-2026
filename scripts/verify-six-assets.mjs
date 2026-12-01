// 🔒 6대 자산 현황판 불변식 — 프로덕션 /api/six-assets 의 값이 원천에서 다시 잰 값과 같은가(2026-12-01 신설)
//   화면의 숫자는 전부 그럴듯해서 눈으로는 틀린 걸 못 잡는다. 그래서 매일 원천(야후 일봉 · 앱 주간 지수 화면)에서 따로 계산해 대조한다:
//   ① 기간 등락(1주 · 1달 · 3달 · 1년)을 같은 끝 날짜에서 날짜로 다시 잰 값과 ±0.15%p 안 ② 날씨 = 1달 · 3달 부호 규칙(= 회전 지도 칸)
//   ③ 꼬리 마지막 점 = [3달, 1달] ④ 레이스 끝 = 100 + 1년 등락 ⑤ 한국 아파트 4주 · 13주 = 주간 지수 화면(/api/re-weekly) 값
//   ⑥ 주식↔비트코인 30일 상관을 원천에서 다시 잰 값과 ±0.02 ⑦ 힌트에 사라/팔라 · 예측 어휘 없음 ⑧ 못 가져온 줄 0
import { PROD_HEADERS } from './prodAuth.mjs'

const APP = 'https://investment-school-2026.vercel.app'
const UA = { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' }
let fail = 0
const check = (label, cond, why = '') => { if (cond) console.log(`✅ ${label}`); else { console.log(`❌ ${label}${why ? ` — ${why}` : ''}`); fail++ } }
const getJson = async (url, headers) => { const r = await fetch(url, { headers, redirect: 'manual', signal: AbortSignal.timeout(90_000) }); if (!(r.headers.get('content-type') ?? '').includes('json')) throw new Error(`JSON 아님 ${r.status}`); return r.json() }

const d = await getJson(`${APP}/api/six-assets`, PROD_HEADERS)
check('응답을 받았다', !!d?.rows, Object.keys(d ?? {}).join(','))
check('못 가져온 줄 0', Array.isArray(d.failed) && d.failed.length === 0, JSON.stringify(d.failed))

// 원천 — 앱과 같은 야후 일봉(range 2y). 끝 날짜는 응답의 lastDate 로 맞춘다(앱은 완성 봉만 쓴다)
const TICKER = { stock: 'SPY', bond: 'TLT', reit: 'VNQ', commodity: 'DBC', crypto: 'BTC-USD', dxy: 'DX-Y.NYB', usdkrw: 'KRW=X', gold: 'GC=F', silver: 'SI=F' }
async function yahoo(t) {
  const j = await getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(t)}?range=2y&interval=1d`, UA)
  const res = j.chart.result[0], c = res.indicators.quote[0].close
  return res.timestamp.map((s, i) => ({ d: new Date(s * 1000).toISOString().slice(0, 10), v: c[i] })).filter(p => typeof p.v === 'number' && p.v > 0)
}
const minus = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) - n * 86400000).toISOString().slice(0, 10)
const at = (pts, d) => { let p = null; for (const x of pts) { if (x.d <= d) p = x; else break } return p }
const ret = (pts, end, n) => { const e = at(pts, end), s = at(pts, minus(end, n)); return e && s ? ((e.v / s.v) - 1) * 100 : null }
const near = (a, b, tol) => a == null || b == null ? a === b : Math.abs(a - b) <= tol
const W = (m3, m1, slow) => m3 == null || m1 == null ? null : (!slow && Math.abs(m3) < 2 && Math.abs(m1) < 1) ? 'flat' : m3 > 0 && m1 > 0 ? 'sun' : m3 <= 0 && m1 > 0 ? 'clear' : m3 > 0 ? 'fade' : 'rain'

const src = {}
for (const [k, t] of Object.entries(TICKER)) {
  const p = d.rows[k]
  if (!p?.ok) { check(`${k} — 줄이 있다`, false, p?.reason ?? '없음'); continue }
  const r = p.data
  src[k] = await yahoo(t)
  const end = r.lastDate
  const mine = { w1: ret(src[k], end, 7), m1: ret(src[k], end, 30), m3: ret(src[k], end, 91), y1: ret(src[k], end, 365) }
  const bad = ['w1', 'm1', 'm3', 'y1'].filter(x => !near(r[x], mine[x] == null ? null : Math.round(mine[x] * 10) / 10, 0.15))
  check(`${r.name} — 기간 등락 4종이 원천에서 다시 잰 값과 같다(끝 ${end})`, bad.length === 0, bad.map(x => `${x} 앱 ${r[x]} · 원천 ${mine[x]?.toFixed(2)}`).join(' / '))
}
for (const [k, p] of Object.entries(d.rows)) {
  if (!p.ok) continue
  const r = p.data, last = r.trail?.[r.trail.length - 1]
  check(`${r.name} — 날씨 = 1달 · 3달 부호 규칙(회전 지도 칸과 같은 판정)`, r.weather === W(r.m3, r.m1, r.slow), `${r.weather} vs ${W(r.m3, r.m1, r.slow)}`)
  check(`${r.name} — 꼬리 마지막 점 = [3달, 1달]`, !!last && near(last[0], r.m3, 0.11) && near(last[1], r.m1, 0.11), JSON.stringify(last))
  if (r.race && r.y1 != null) check(`${r.name} — 레이스 끝 = 100 + 1년 등락`, near(r.race[r.race.length - 1], 100 + r.y1, 0.15), `${r.race[r.race.length - 1]} vs ${100 + r.y1}`)
}

// 한국 주식(코스피) — 네이버 일봉(앱과 같은 원천)에서 같은 끝 날짜로 다시
{
  const p = d.rows.krstock
  if (!p?.ok) check('한국 주식 — 줄이 있다', false, p?.reason ?? '없음')
  else {
    const r = p.data
    const xml = new TextDecoder('euc-kr').decode(await (await fetch('https://fchart.stock.naver.com/sise.nhn?symbol=KOSPI&timeframe=day&count=480&requestType=0', { signal: AbortSignal.timeout(30_000) })).arrayBuffer())
    const pts = Array.from(xml.matchAll(/data="([^"]+)"/g)).map(m => m[1].split('|')).filter(x => x.length >= 6 && +x[4] > 0).map(x => ({ d: `${x[0].slice(0, 4)}-${x[0].slice(4, 6)}-${x[0].slice(6, 8)}`, v: +x[4] }))
    const mine = { w1: ret(pts, r.lastDate, 7), m1: ret(pts, r.lastDate, 30), m3: ret(pts, r.lastDate, 91), y1: ret(pts, r.lastDate, 365) }
    const bad = ['w1', 'm1', 'm3', 'y1'].filter(x => !near(r[x], mine[x] == null ? null : Math.round(mine[x] * 10) / 10, 0.15))
    check(`한국 주식(코스피) — 기간 등락 4종이 네이버에서 다시 잰 값과 같다(끝 ${r.lastDate})`, bad.length === 0, bad.map(x => `${x} 앱 ${r[x]} · 원천 ${mine[x]?.toFixed(2)}`).join(' / '))
  }
}

// 한국 아파트 = 앱 주간 지수 화면 값(같은 원천 · 같은 계산)
const re = await getJson(`${APP}/api/re-weekly`, PROD_HEADERS)
const nat = re.regions.find(x => x.name === '전국'), apt = d.rows.apt?.ok ? d.rows.apt.data : null
check('한국 아파트 4주 · 13주 · 1주 = 주간 지수 화면(/api/re-weekly) 값', !!apt && apt.m1 === nat.w4 && apt.m3 === nat.w13 && apt.w1 === nat.w1 && apt.lastDate === re.asOfWeek, `${apt?.m1}/${nat?.w4} · ${apt?.m3}/${nat?.w13} · ${apt?.lastDate}/${re.asOfWeek}`)
const v = re.series.map(s => s['전국']), n = v.length
check('한국 아파트 1년 = 같은 계열의 52주 전 대비', !!apt && apt.y1 === Math.round((v[n - 1] / v[n - 53] - 1) * 1000) / 10, `${apt?.y1}`)

// 30일 상관 — 주식↔비트코인을 원천에서 다시(앱과 같은 끝 날짜 · 6계열 공통 거래일)
if (d.corr?.ok && src.stock && src.crypto) {
  const keys = ['stock', 'bond', 'reit', 'commodity', 'crypto', 'dxy']
  for (const k of keys) if (!src[k]) src[k] = await yahoo(TICKER[k])
  const maps = keys.map(k => new Map(src[k].filter(p => p.d <= d.corr.data.to).map(p => [p.d, p.v])))
  const common = [...maps[0].keys()].filter(x => maps.every(m => m.has(x))).sort().slice(-31)
  const rr = m => common.slice(1).map((x, i) => m.get(x) / m.get(common[i]) - 1)
  const a = rr(maps[0]), b = rr(maps[4]), ma = a.reduce((s, x) => s + x, 0) / a.length, mb = b.reduce((s, x) => s + x, 0) / b.length
  let sab = 0, sa = 0, sb = 0; for (let i = 0; i < a.length; i++) { sab += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2 }
  const mine = sab / Math.sqrt(sa * sb), app = d.corr.data.pairs.find(p => p.a === 'stock' && p.b === 'crypto')?.r
  check(`주식↔비트코인 30일 상관이 원천에서 다시 잰 값과 같다(${d.corr.data.from}~${d.corr.data.to})`, near(app, Math.round(mine * 100) / 100, 0.02), `앱 ${app} · 원천 ${mine.toFixed(3)}`)
  check('상관 창 = 30거래일', d.corr.data.days === 30, String(d.corr.data.days))
} else check('상관 블록이 있다', false, d.corr?.reason ?? '없음')

// 문장 — 사라/팔라 · 예측 어휘 금지, 오늘의 한 줄은 맑음 줄 이름을 담는다
const texts = [d.headline, ...(d.hints ?? []).map(h => h.text)]
check('힌트 · 한 줄에 사라/팔라 · 예측 어휘가 없다', !texts.some(t => /사세요|파세요|매수하|매도하|오를 것|내릴 것|전망/.test(t)))
const sunNames = Object.values(d.rows).filter(p => p.ok && p.data.weather === 'sun').map(p => p.data.name)
check('오늘의 한 줄이 맑음 줄 이름을 전부 담는다', sunNames.every(nm => d.headline.includes(nm)), `${d.headline} / ${sunNames.join(',')}`)
check('계절이 있다', !!d.season?.ok, d.season?.reason ?? '')

if (fail) { console.log(`\n❌ ${fail}건 실패`); process.exit(1) }
console.log('\n✅ 전부 통과 (6대 자산)')
