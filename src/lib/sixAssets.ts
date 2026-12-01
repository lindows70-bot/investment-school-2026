// 6대 자산 현황판 계산 SSOT — 기간 등락(날짜로 찾음) · 날씨(= 회전 지도 칸) · 1년 레이스 · 회전 꼬리 · 주간 지수 통계 · 관계 말 · 교과서 판정 · 계절 1순위 · 오늘의 한 줄과 힌트(순수 함수)
//   라우트(/api/six-assets)가 계산하고, 화면은 표시만, 야간 불변식(verify-six-assets)은 같은 함수로 독립 재계산한다.
//   ⛔ 사라/팔라 · 예측 · 승률을 만들지 않는다 — 힌트는 판에 있는 값을 문장으로 옮긴 것뿐이다(설계 docs/six-assets).
import type { Quadrant } from './seasonNavigator'

export interface DPt { d: string; v: number }          // d = 'YYYY-MM-DD'(오름차순)
export type Weather = 'sun' | 'clear' | 'flat' | 'fade' | 'rain'
export const WEATHER_KO: Record<Weather, string> = { sun: '맑음', clear: '갬', flat: '흐림', fade: '흐려짐', rain: '비' }
export const WEATHER_ROLE: Record<Weather, string> = { sun: '주도', clear: '살아남', flat: '제자리', fade: '약해짐', rain: '부진' }
/** 흐림(제자리) 기준 — 3달 ±2% · 1달 ±1% 안. 서술용 기준(백테스트 아님)이라 화면에 그대로 적는다 */
export const FLAT_M3 = 2
export const FLAT_M1 = 1

export type RowKey = 'krstock' | 'stock' | 'bond' | 'reit' | 'apt' | 'commodity' | 'gold' | 'silver' | 'crypto' | 'dxy' | 'usdkrw'
export type FootKey = 'ktb10' | 'aptSeoul' | 'wti' | 'upbitBtc'

/** 한 줄(그래프 · 지도에 오르는 계열). unit 은 가격 표시 방법, slow = 주간 지수(1달 = 4주 · 3달 = 13주, 흐림 기준 없음) */
export interface SixRow {
  key: RowKey; name: string; rep: string
  unit: 'usd' | 'krw' | 'index'
  last: number; lastDate: string
  w1: number | null; m1: number | null; m3: number | null; y1: number | null
  weather: Weather | null
  race: number[] | null                          // 1년 전 = 100, 주 단위
  trail: [number | null, number | null][]        // 최근 4주의 [3달, 1달] 등락
  slow?: boolean
  kr?: boolean                                   // 한국 쪽(화면에서 점선 · 속이 빈 점)
}
export interface SixFoot { key: FootKey; name: string; last: number | null; lastDate: string; a: number | null; aName: string; b: number | null; bName: string; unit: 'krw' | 'usd' | 'index' }
export interface SixCorrPair { a: RowKey; b: RowKey; r: number | null }
export interface SixTextbook { id: string; rule: string; r: number | null; word: string | null; verdict: string | null; note: string }
export interface SixHint { tag: string; text: string }

const DAY = 86_400_000
const r1 = (x: number) => Math.round(x * 10) / 10
/** 시작 값이 요청 날짜보다 이만큼 넘게 앞서면(자료에 구멍) 그 등락은 잴 수 없는 것으로 본다 */
const MAX_GAP_DAYS = 10

export const minusDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) - n * DAY).toISOString().slice(0, 10)

/** d 이하의 마지막 점(휴장일이면 그 전 거래일) */
export function valueAt(pts: DPt[], d: string): DPt | null {
  let p: DPt | null = null
  for (const x of pts) { if (x.d <= d) p = x; else break }
  return p
}

/** endD 에서 days 일 전 대비 등락 %(소수 1). 날짜로 찾는다 — 인덱스로 세면 구멍 난 자료가 조용히 다른 기간이 된다(CLAUDE.md CPI 사고) */
export function retDays(pts: DPt[], endD: string, days: number): number | null {
  const want = minusDays(endD, days)
  const e = valueAt(pts, endD), s = valueAt(pts, want)
  if (!e || !s || !(s.v > 0)) return null
  if ((Date.parse(`${want}T00:00:00Z`) - Date.parse(`${s.d}T00:00:00Z`)) / DAY > MAX_GAP_DAYS) return null
  return r1((e.v / s.v - 1) * 100)
}

export interface PeriodRet { w1: number | null; m1: number | null; m3: number | null; y1: number | null }
export function periodReturns(pts: DPt[]): PeriodRet {
  const end = pts[pts.length - 1]?.d
  if (!end) return { w1: null, m1: null, m3: null, y1: null }
  return { w1: retDays(pts, end, 7), m1: retDays(pts, end, 30), m3: retDays(pts, end, 91), y1: retDays(pts, end, 365) }
}

/** 날씨 — 1달 · 3달 부호. 회전 지도의 칸과 같은 판정이라 두 그림이 다른 말을 할 수 없다.
 *  slow(주간 아파트 지수)는 흐림 기준을 쓰지 않는다 — 쓰면 서울 1년 +10%가 '제자리'로 나온다(2026-12-01 실측) */
export function weatherOf(m3: number | null, m1: number | null, slow = false): Weather | null {
  if (m3 == null || m1 == null) return null
  if (!slow && Math.abs(m3) < FLAT_M3 && Math.abs(m1) < FLAT_M1) return 'flat'
  if (m3 > 0 && m1 > 0) return 'sun'
  if (m3 <= 0 && m1 > 0) return 'clear'
  if (m3 > 0 && m1 <= 0) return 'fade'
  return 'rain'
}

/** 1년 레이스 — 주(월요일 시작)의 마지막 점, 1년 전 날짜의 값 = 100. 1년치가 없으면 null */
export function weeklyRace(pts: DPt[]): number[] | null {
  const end = pts[pts.length - 1]?.d
  if (!end) return null
  const start = minusDays(end, 365), base = valueAt(pts, start)
  if (!base || (Date.parse(`${start}T00:00:00Z`) - Date.parse(`${base.d}T00:00:00Z`)) / DAY > MAX_GAP_DAYS) return null
  const wk = new Map<string, DPt>()
  for (const x of pts) {
    if (x.d <= start) continue
    const t = Date.parse(`${x.d}T00:00:00Z`), dow = (new Date(t).getUTCDay() + 6) % 7
    wk.set(new Date(t - dow * DAY).toISOString().slice(0, 10), x)
  }
  return Array.from(wk.values()).map(x => r1((x.v / base.v) * 100))
}

/** 회전 꼬리 — 3주 전 · 2주 전 · 1주 전 · 지금의 [3달, 1달] 등락 */
export function trailOf(pts: DPt[]): [number | null, number | null][] {
  const end = pts[pts.length - 1]?.d
  if (!end) return []
  return [21, 14, 7, 0].map(o => { const d = minusDays(end, o); return [retDays(pts, d, 91), retDays(pts, d, 30)] as [number | null, number | null] })
}

/** 주간 지수(부동산원 아파트) — 52주 등락 · 1년 레이스 · 꼬리. 주 순번으로 센다(앱 주간 지수 화면 /api/re-weekly 와 같은 방법 · 같은 반올림).
 *  null(빠진 주)이 창 안에 있으면 순번이 밀려 다른 기간이 되므로 그 값은 null 로 둔다 */
export function weeklyIndexStats(vals: (number | null)[]): { w52: number | null; race: number[] | null; trail: [number | null, number | null][] } {
  const pc = (a: number, b: number) => Math.round((a / b - 1) * 1000) / 10
  const n = vals.length
  const win = vals.slice(-57)
  const clean = win.length === 57 && win.every((x): x is number => typeof x === 'number' && x > 0)
  if (!clean) return { w52: null, race: null, trail: [] }
  const v = vals as number[]
  const base = v[n - 53]
  return {
    w52: pc(v[n - 1], base),
    race: v.slice(-53).map(x => r1((x / base) * 100)),
    trail: [3, 2, 1, 0].map(o => [pc(v[n - 1 - o], v[n - 14 - o]), pc(v[n - 1 - o], v[n - 5 - o])] as [number, number]),
  }
}

/** 관계 말 — |r| 0.2 · 0.4 · 0.7 경계(서술용) */
export function corrWord(r: number): string {
  const a = Math.abs(r)
  if (a < 0.2) return '거의 무관'
  return (a < 0.4 ? '약하게 ' : a < 0.7 ? '뚜렷하게 ' : '강하게 ') + (r > 0 ? '같이' : '반대로')
}

/** 교과서 관계 판정 — expect = 교과서가 말하는 방향(+1 같이 · −1 반대로) */
export function textbookVerdict(r: number | null, expect: 1 | -1): string | null {
  if (r == null) return null
  const a = Math.abs(r)
  if (a < 0.2) return '요즘은 안 맞아요'
  if (Math.sign(r) !== expect) return '요즘은 거꾸로예요'
  return a >= 0.4 ? '그대로 맞아요' : '약하게만 맞아요'
}

// ── 계절 나침반 — 앱 4계절(성장 × 물가)과 같은 칸 나눔의 교과서 ─────────────────────────
//   메릴린치 '투자 시계'(Greetham · Hartnett, 2004-11-10 Global Asset Allocation) 표: 리플레이션 → 채권 · 회복 → 주식 · 과열 → 원자재 · 스태그플레이션 → 현금.
//   앱 계절과 칸이 같다(봄 = 성장↑물가↓ = 회복 · 여름 = 과열 · 가을 = 스태그플레이션 · 겨울 = 성장↓물가↓ = 리플레이션). 2026-12-01 원문 확인.
//   부동산 · 암호화폐 · 외환은 이 표에 자리가 없다 — 지어내지 않는다.
export type ClockBest = 'stock' | 'commodity' | 'cash' | 'bond'
export type ClockQuad = Exclude<Quadrant, 'shoulder'>
export const CLOCK: Record<ClockQuad, { season: string; axes: string; best: ClockBest; bestKo: string }> = {
  goldilocks: { season: '봄', axes: '성장 ↑ · 물가 ↓', best: 'stock', bestKo: '주식' },
  inflation: { season: '여름', axes: '성장 ↑ · 물가 ↑', best: 'commodity', bestKo: '원자재' },
  stagflation: { season: '가을', axes: '성장 ↓ · 물가 ↑', best: 'cash', bestKo: '현금' },
  recession: { season: '겨울', axes: '성장 ↓ · 물가 ↓', best: 'bond', bestKo: '채권' },
}
export const CLOCK_ORDER: ClockQuad[] = ['goldilocks', 'inflation', 'stagflation', 'recession']
export const CLOCK_SOURCE = "메릴린치 '투자 시계'(2004)"
/** 교과서 1순위 → 현황판의 대표 줄 */
export const CLOCK_ROW: Record<ClockBest, RowKey | null> = { stock: 'stock', commodity: 'commodity', bond: 'bond', cash: null }

// ── 문장 ───────────────────────────────────────────────────────────────────────
export const pctText = (v: number) => `${Math.abs(v) < 0.05 ? '' : v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}%`
export const rText = (r: number) => `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toFixed(2)}`
const lastHangul = (w: string) => { for (let i = w.length - 1; i >= 0; i--) { const c = w.charCodeAt(i); if (c >= 0xac00 && c <= 0xd7a3) return c } return null }
/** 받침이 있으면 a, 없으면 b(이에요/예요 · 과/와 · 은/는) */
export const josa = (w: string, withBatchim: string, without: string) => { const c = lastHangul(w); return c != null && (c - 0xac00) % 28 !== 0 ? withBatchim : without }

/** 숫자 뒤 '으로/로' — 끝자리 읽는 소리로(영 · 삼 · 육은 받침 → 으로, 일 · 칠 · 팔은 ㄹ 받침 → 로, 나머지 받침 없음 → 로) */
export const roAfterNumber = (s: string) => (/[036]$/.test(s) ? '으로' : '로')

export interface RowLite { key: RowKey; name: string; m1: number | null; m3: number | null; y1: number | null; weather: Weather | null; slow?: boolean }

/** 오늘의 한 줄 — 맑음 · 비인 줄의 이름(값이 있는 줄만) */
export function headlineOf(rows: RowLite[]): string {
  const sun = rows.filter(r => r.weather === 'sun').map(r => r.name)
  const rain = rows.filter(r => r.weather === 'rain').map(r => r.name)
  if (!sun.length && !rain.length) return '뚜렷하게 오르거나 내리는 자산이 없어요'
  const a = sun.length ? `맑은 곳은 ${sun.join(' · ')}` : '맑은 곳이 없어요'
  const b = rain.length ? `${rain.join(' · ')} 쪽은 비가 와요` : '비가 오는 곳은 없어요'
  return `${a} — ${b}`
}

/** 오늘의 힌트 — 판에 있는 값에서만 만든다(LLM 없음). 값이 빠진 힌트는 만들지 않는다 */
export function buildHints(rows: Partial<Record<RowKey, RowLite>>, usQuad: Quadrant | null, pairs: SixCorrPair[], names: Record<RowKey, string>): SixHint[] {
  const out: SixHint[] = []
  const W = (r: RowLite) => (r.weather ? WEATHER_KO[r.weather] : '')
  const iy = (w: string) => `${w}${josa(w, '이에요', '예요')}`

  const ks = rows.krstock, us = rows.stock
  if (ks?.weather && us?.weather && ks.m1 != null && ks.m3 != null && us.m1 != null && us.m3 != null) {
    out.push({ tag: '주식', text: `한국 주식(코스피)은 ${W(ks)}(3달 ${pctText(ks.m3)} · 1달 ${pctText(ks.m1)}), 미국 주식은 ${W(us)}(3달 ${pctText(us.m3)} · 1달 ${pctText(us.m1)})${ks.weather === us.weather ? ' — 둘이 같은 날씨예요.' : ' — 같은 주식도 나라마다 날씨가 달라요.'}${ks.y1 != null && us.y1 != null ? ` 1년은 한국 ${pctText(ks.y1)} · 미국 ${pctText(us.y1)}.` : ''}` })
  }

  const dxy = rows.dxy, krw = rows.usdkrw
  if (dxy?.weather && krw?.weather && dxy.m1 != null && krw.m1 != null) {
    const head = dxy.weather !== krw.weather
      ? `세계 기준 달러(달러 인덱스)는 ${W(dxy)}인데, 원화로 사는 달러(원/달러)는 ${iy(W(krw))}.`
      : `달러 인덱스와 원/달러가 같은 날씨(${W(dxy)})예요.`
    const tail = krw.y1 != null && Math.abs(krw.y1) >= 0.05 ? ` 한국에서 달러 값은 1년 새 ${Math.abs(krw.y1).toFixed(1)}% ${krw.y1 < 0 ? '싸졌어요' : '비싸졌어요'}.` : ''
    out.push({ tag: '달러', text: `${head} 이번 달 달러 인덱스 ${pctText(dxy.m1)} · 원/달러 ${pctText(krw.m1)}.${tail}` })
  }

  const reit = rows.reit, apt = rows.apt
  if (reit?.weather && apt?.weather && reit.m1 != null && reit.m3 != null && apt.m1 != null && apt.m3 != null) {
    const same = reit.weather === apt.weather
    out.push({ tag: '부동산', text: `미국 리츠는 ${W(reit)}(3달 ${pctText(reit.m3)} · 1달 ${pctText(reit.m1)}), 한국 아파트는 ${W(apt)}(13주 ${pctText(apt.m3)} · 4주 ${pctText(apt.m1)})${same ? ' — 둘이 같은 날씨예요.' : " — 같은 '부동산'도 나라마다 날씨가 달라요."}` })
  }

  if (usQuad === 'shoulder') out.push({ tag: '계절', text: '미국은 간절기(지표가 엇갈림)라 교과서 1순위를 정하지 않아요.' })
  else if (usQuad) {
    const c = CLOCK[usQuad], key = CLOCK_ROW[c.best], row = key ? rows[key] : undefined
    if (c.best === 'cash') out.push({ tag: '계절', text: `미국은 ${c.season} — 교과서(${CLOCK_SOURCE})는 현금을 먼저 꼽아요(6대 자산 밖이라 이 판엔 없어요).` })
    else if (row?.weather && row.m1 != null) {
      const turn = row.weather === 'sun' ? ' 교과서와 지금 흐름이 같은 쪽이에요.' : row.weather === 'rain' || row.weather === 'fade' ? ' 교과서와 지금 흐름이 갈리는 때예요.' : ''
      out.push({ tag: '계절', text: `미국은 ${c.season}이라 교과서는 ${c.bestKo} 편이에요. ${names[row.key]}의 지금 날씨는 ${W(row)}(1달 ${pctText(row.m1)}${row.y1 != null ? ` · 1년 ${pctText(row.y1)}` : ''}).${turn}` })
    }
  }

  const strong = pairs.filter((p): p is SixCorrPair & { r: number } => p.r != null).sort((p, q) => Math.abs(q.r) - Math.abs(p.r))[0]
  if (strong && Math.abs(strong.r) >= 0.2) {
    const a = names[strong.a], b = names[strong.b]
    const tail = strong.r >= 0.4 ? ' — 둘을 같이 들면 나눠 담은 효과가 작아요.' : strong.r <= -0.4 ? ' — 한쪽이 빠질 때 다른 쪽이 받쳐 준 셈이에요.' : '.'
    out.push({ tag: '관계', text: `${a}${josa(a, '과', '와')} ${b}${josa(b, '이', '가')} 요즘 ${rText(strong.r)}${roAfterNumber(rText(strong.r))} ${corrWord(strong.r)} 움직여요${tail}` })
  }
  return out
}
