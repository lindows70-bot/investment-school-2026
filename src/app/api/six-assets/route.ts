// 6대 자산 현황판 API — 주식 · 채권 · 부동산 · 원자재 · 암호화폐 · 외환의 기간 등락 · 날씨 · 1년 레이스 · 회전 꼬리 · 30일 상관 · 교과서 대조 · 계절 · 힌트(공개 · 입력 없음)
//   캔들 = techChartData SSOT(야후 · 네이버) · 한국 아파트 = /api/re-weekly(부동산원 SSOT, 자기 호출) · 계절 = currentSeason SSOT · 상관 = assetCorr SSOT(상관 레이더와 같은 공식).
//   계산은 전부 lib/sixAssets 순수 함수. 행마다 Part(성공/실패)라 한 원천이 죽어도 나머지는 그대로 나가고, 부분 실패는 짧게(3분)만 저장된다(marketBoardCache).
export const dynamic = 'force-dynamic'
export const maxDuration = 60

import { NextResponse } from 'next/server'
import { getTechCandles, dropIncompleteBar, type TechCandle } from '@/lib/techChartData'
import { upbitJson } from '@/lib/upbit'
import { getCurrentSeason } from '@/lib/currentSeason'
import { internalHeaders } from '@/lib/internalAuth'
import { commonReturns, pearson } from '@/lib/assetCorr'
import { okPart, failPart, usSessionTtlMs, type Part } from '@/lib/marketBoardShared'
import { boardCached } from '@/lib/marketBoardCache'
import type { ReWeeklyApi } from '@/app/api/re-weekly/route'
import type { Quadrant } from '@/lib/seasonNavigator'
import {
  periodReturns, weatherOf, weeklyRace, trailOf, weeklyIndexStats, corrWord, textbookVerdict, headlineOf, buildHints, pctText,
  type DPt, type SixRow, type SixFoot, type SixCorrPair, type SixTextbook, type SixHint, type RowKey, type FootKey, type RowLite,
} from '@/lib/sixAssets'

/** 응답 내용이 바뀌면 올린다(필드 추가 · 문구 변경 포함) — 날짜 없는 키 */
const KEY = 'six-assets-v2'   // v2(2026-12-01): 한국 주식(코스피) 줄 추가 · 카드 아래 코스피 한 줄 제거 · 주식 힌트

export interface SixAssetsResp {
  rows: Record<RowKey, Part<SixRow>>
  foot: Record<FootKey, Part<SixFoot>>
  corr: Part<{ days: number; from: string | null; to: string | null; pairs: SixCorrPair[] }>
  textbook: Part<SixTextbook[]>
  season: Part<{ us: Quadrant; kr: Quadrant }>
  headline: string
  hints: SixHint[]
  names: Record<RowKey, string>
}

const NAMES: Record<RowKey, string> = {
  krstock: '한국 주식', stock: '미국 주식', bond: '미국 장기국채', reit: '미국 리츠', apt: '한국 아파트', commodity: '종합 원자재',
  gold: '금', silver: '은', crypto: '비트코인', dxy: '달러 인덱스', usdkrw: '원/달러',
}
// 야후(미국 세션 기준으로 완성 봉만) — 원/달러 · 금 · 은 · 비트코인도 같은 기준일에 맞춘다
const US: Record<string, string> = {
  stock: 'SPY', bond: 'TLT', reit: 'VNQ', commodity: 'DBC', crypto: 'BTC-USD', dxy: 'DX-Y.NYB', usdkrw: 'KRW=X', gold: 'GC=F', silver: 'SI=F', tnx: '^TNX', wti: 'CL=F',
}
const KR: Record<string, string> = { kospi: 'KOSPI', ktb10: '148070' }
const SRC_Y = '야후 파이낸스 일봉', SRC_N = '네이버 일봉', SRC_RONE = '한국부동산원 주간 아파트 매매지수', SRC_UP = '업비트 일봉'
const MIN_BARS = 260

const toPts = (cs: TechCandle[]): DPt[] => cs.filter(c => c.close > 0).map(c => ({ d: String(c.date).slice(0, 10), v: c.close }))

async function candles(ticker: string, market: 'US' | 'KR'): Promise<DPt[]> {
  const cs = await getTechCandles(ticker, market, 'D').catch(() => [] as TechCandle[])
  return toPts(dropIncompleteBar(cs, market))
}

function rowOf(key: RowKey, rep: string, unit: SixRow['unit'], pts: DPt[], extra: Partial<SixRow> = {}, src = SRC_Y): Part<SixRow> {
  if (pts.length < MIN_BARS) return failPart(`일봉 ${pts.length}개`, src)
  const r = periodReturns(pts), last = pts[pts.length - 1]
  return okPart<SixRow>({
    key, name: NAMES[key], rep, unit, last: last.v, lastDate: last.d, ...r,
    weather: weatherOf(r.m3, r.m1), race: weeklyRace(pts), trail: trailOf(pts), ...extra,
  }, last.d, src)
}

async function build() {
  const base = process.env.NEXT_PUBLIC_APP_URL || 'https://investment-school-2026.vercel.app'
  const usKeys = Object.keys(US)
  const [usList, krList, upbit, reWeekly, season] = await Promise.all([
    Promise.all(usKeys.map(k => candles(US[k], 'US'))),
    Promise.all(Object.keys(KR).map(k => candles(KR[k], 'KR'))),
    upbitJson<{ candle_date_time_kst: string; trade_price: number }[]>('/candles/days?market=KRW-BTC&count=60').catch(() => null),
    // 자기 호출은 NEXT_PUBLIC_APP_URL 로만(크론은 로그인 보호된 배포 고유 주소로 들어온다) · JSON 인지 확인 · 리다이렉트 따라가지 않음
    fetch(`${base}/api/re-weekly`, { cache: 'no-store', redirect: 'manual', headers: internalHeaders(), signal: AbortSignal.timeout(25_000) })
      .then(async r => (r.ok && (r.headers.get('content-type') ?? '').includes('json') ? (await r.json()) as ReWeeklyApi : null))
      .catch(() => null),
    getCurrentSeason(base).catch(() => null),
  ])
  const P: Record<string, DPt[]> = Object.fromEntries(usKeys.map((k, i) => [k, usList[i]]))
  const K: Record<string, DPt[]> = Object.fromEntries(Object.keys(KR).map((k, i) => [k, krList[i]]))

  // ── 한국 아파트(주간) — 1주 · 4주 · 13주는 앱 주간 지수 화면 값 그대로, 52주 · 레이스 · 꼬리는 같은 계열로 ──
  let apt: Part<SixRow> = failPart('주간 지수 응답 없음', SRC_RONE)
  let aptSeoul: Part<SixFoot> = failPart('주간 지수 응답 없음', SRC_RONE)
  const nat = reWeekly?.regions?.find(r => r.name === '전국'), seo = reWeekly?.regions?.find(r => r.name === '서울')
  if (reWeekly && nat && nat.w4 != null && nat.w13 != null) {
    const st = weeklyIndexStats(reWeekly.series.map(s => s['전국']))
    apt = okPart<SixRow>({
      key: 'apt', name: NAMES.apt, rep: '전국 매매지수(주간)', unit: 'index', last: nat.latest, lastDate: reWeekly.asOfWeek,
      w1: nat.w1, m1: nat.w4, m3: nat.w13, y1: st.w52, weather: weatherOf(nat.w13, nat.w4, true), race: st.race, trail: st.trail, slow: true, kr: true,
    }, reWeekly.asOf, SRC_RONE)
    if (seo) aptSeoul = okPart<SixFoot>({ key: 'aptSeoul', name: '서울 아파트', last: seo.latest, lastDate: reWeekly.asOfWeek, a: seo.w13, aName: '13주', b: weeklyIndexStats(reWeekly.series.map(s => s['서울'])).w52, bName: '1년', unit: 'index' }, reWeekly.asOf, SRC_RONE)
  }

  const rows: Record<RowKey, Part<SixRow>> = {
    // 한국 주식 = 코스피 지수(네이버 · 완성 봉은 NXT 20:00 KST 뒤) — 사용자 요청(2026-12-01 "미국주식뿐 아니라 한국주식도")
    krstock: rowOf('krstock', '코스피', 'index', K.kospi, { kr: true }, SRC_N),
    stock: rowOf('stock', 'S&P500 (SPY)', 'usd', P.stock),
    bond: rowOf('bond', 'TLT', 'usd', P.bond),
    reit: rowOf('reit', 'VNQ', 'usd', P.reit),
    apt,
    commodity: rowOf('commodity', 'DBC', 'usd', P.commodity),
    gold: rowOf('gold', '온스당 · 선물', 'usd', P.gold),
    silver: rowOf('silver', '온스당 · 선물', 'usd', P.silver),
    crypto: rowOf('crypto', 'BTC', 'usd', P.crypto),
    dxy: rowOf('dxy', 'DXY · 세계 기준', 'index', P.dxy),
    usdkrw: rowOf('usdkrw', '한국에서 달러 값', 'krw', P.usdkrw, { kr: true }),
  }

  // ── 카드 아래 한국 쪽 한 줄 ──
  const footOf = (key: FootKey, name: string, pts: DPt[], unit: SixFoot['unit'], src: string): Part<SixFoot> => {
    if (pts.length < 40) return failPart(`일봉 ${pts.length}개`, src)
    const r = periodReturns(pts), last = pts[pts.length - 1]
    return okPart<SixFoot>({ key, name, last: last.v, lastDate: last.d, a: r.m1, aName: '1달', b: r.y1, bName: '1년', unit }, last.d, src)
  }
  const up: DPt[] = (upbit ?? []).map(x => ({ d: x.candle_date_time_kst.slice(0, 10), v: x.trade_price })).filter(x => x.v > 0).sort((a, b) => a.d.localeCompare(b.d))
  const foot: Record<FootKey, Part<SixFoot>> = {
    ktb10: footOf('ktb10', '한국 국고채10년(KOSEF)', K.ktb10, 'krw', SRC_N),
    aptSeoul,
    wti: footOf('wti', 'WTI 원유', P.wti, 'usd', SRC_Y),
    upbitBtc: footOf('upbitBtc', '업비트 비트코인', up, 'krw', SRC_UP),
  }

  // ── 30일 상관(일간 6계열) · 교과서 대조 ──
  const mapOf = (pts: DPt[]) => new Map(pts.map(p => [p.d, p.v]))
  const DAILY: RowKey[] = ['stock', 'bond', 'reit', 'commodity', 'crypto', 'dxy']
  let corr: SixAssetsResp['corr'] = failPart('공통 거래일 부족', SRC_Y)
  const pairs: SixCorrPair[] = []
  if (DAILY.every(k => (P[k]?.length ?? 0) >= MIN_BARS)) {
    const cr = commonReturns(DAILY.map(k => mapOf(P[k])), 30)
    for (let i = 0; i < DAILY.length; i++) for (let j = i + 1; j < DAILY.length; j++) {
      const r = pearson(cr.returns[i], cr.returns[j])
      pairs.push({ a: DAILY[i], b: DAILY[j], r: r == null ? null : Math.round(r * 100) / 100 })
    }
    const fx = commonReturns([mapOf(P.dxy), mapOf(P.usdkrw)], 30)
    const rfx = pearson(fx.returns[0] ?? [], fx.returns[1] ?? [])
    pairs.push({ a: 'dxy', b: 'usdkrw', r: rfx == null ? null : Math.round(rfx * 100) / 100 })
    if (cr.days >= 20) corr = okPart({ days: cr.days, from: cr.from, to: cr.to, pairs }, cr.to, SRC_Y)
  }
  const pr = (a: RowKey, b: RowKey) => pairs.find(p => (p.a === a && p.b === b) || (p.a === b && p.b === a))?.r ?? null
  const pairR = (ma: DPt[], mb: DPt[], diffA = false) => {
    if (ma.length < 40 || mb.length < 40) return null
    const c = commonReturns([mapOf(ma), mapOf(mb)], 30, [diffA, false])
    const r = pearson(c.returns[0] ?? [], c.returns[1] ?? [])
    return r == null ? null : Math.round(r * 100) / 100
  }
  const tb = (id: string, rule: string, r: number | null, expect: 1 | -1, note: string): SixTextbook => ({ id, rule, r, word: r == null ? null : corrWord(r), verdict: textbookVerdict(r, expect), note })
  const dxyR = rows.dxy.ok ? rows.dxy.data : null, krwR = rows.usdkrw.ok ? rows.usdkrw.data : null
  const textbookList: SixTextbook[] = [
    tb('rate-bond', '금리가 오르면 장기채는 내린다', pairR(P.tnx, P.bond, true), -1, '미국 10년 금리의 하루 변화 vs 장기국채(TLT).'),
    tb('stock-crypto', '주식과 비트코인은 같이 움직인다', pr('stock', 'crypto'), 1, '앱 상관 레이더와 같은 공식 · 같은 30거래일.'),
    tb('dollar-won', '달러가 세지면 원화는 약해진다(원/달러↑)', pr('dxy', 'usdkrw'), 1,
      dxyR?.m1 != null && krwR?.m1 != null ? `이번 달 달러 인덱스 ${pctText(dxyR.m1)} · 원/달러 ${pctText(krwR.m1)}.` : '달러 인덱스 vs 원/달러.'),
    tb('stock-bond', '주식이 빠지면 채권이 받쳐준다', pr('stock', 'bond'), -1, '주식(SPY) vs 장기국채(TLT).'),
    tb('dollar-gold', '달러가 오르면 금은 내린다', pairR(P.dxy, P.gold), -1, '달러 인덱스 vs 금(온스당 선물).'),
  ]
  const textbook: SixAssetsResp['textbook'] = textbookList.some(t => t.r != null) ? okPart(textbookList, corr.ok ? corr.data.to : null, SRC_Y) : failPart('상관을 잴 수 없음', SRC_Y)

  const seasonPart: SixAssetsResp['season'] = season ? okPart({ us: season.usQuad, kr: season.krQuad }, null, '앱 4계절 내비게이터') : failPart('계절 판정 실패', '앱 4계절 내비게이터')

  // ── 오늘의 한 줄 · 힌트(값이 있는 줄만) ──
  const lite: Partial<Record<RowKey, RowLite>> = {}
  for (const k of Object.keys(rows) as RowKey[]) {
    const p = rows[k]
    if (p.ok) lite[k] = { key: k, name: NAMES[k], m1: p.data.m1, m3: p.data.m3, y1: p.data.y1, weather: p.data.weather, slow: p.data.slow }
  }
  const headline = headlineOf(Object.values(lite) as RowLite[])
  const hints = buildHints(lite, season?.usQuad ?? null, pairs.filter(p => DAILY.includes(p.a) && DAILY.includes(p.b)), NAMES)

  return { rows, foot, corr, textbook, season: seasonPart, headline, hints, names: NAMES } satisfies SixAssetsResp
}

export async function GET() {
  const ttl = usSessionTtlMs(Date.now(), 10 * 60_000, 60 * 60_000)
  const body = await boardCached(KEY, ttl, build)
  return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } })
}
