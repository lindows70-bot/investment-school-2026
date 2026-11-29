// 미국 시장 탭 원천 — 네이버 해외 종목 순위(상승·하락·거래량·거래대금·시총)와 SPY·QQQ 장중(야후 5분봉)을 읽는 서버 lib
//   원천 실측(2026-09-27, 미국 9/25 마감값): 순위 목록은 **주식만**(ETF 없음) 나오고, 상승 1위가 시총 2천만 달러짜리(+309%)였다
//   → 초소형주·상장 직후·권리/유닛을 걸러내고 걸러낸 개수를 싣는다. 목록엔 기준 시각 필드가 없다(asOf null — 지어내지 않는다).
import { type Part, okPart, failPart, num, downsample, getJson } from './marketBoardShared'
import type { IntradayPoint, MoverList } from './krMarketBoard'

export const US_MOVER_KINDS = ['up', 'down', 'quantTop', 'priceTop', 'marketValue'] as const
export type UsMoverKind = typeof US_MOVER_KINDS[number]

/** 시총 3억 달러 미만(마이크로캡)은 거른다 — 2026-10-09 사용자 확정(9/27 임시값 그대로) */
export const US_MIN_CAP_USD = 300_000_000
/** 상장일(listedAt)이 기준 시각에서 7일 안이면 '상장 직후'로 거른다(목록에 거래일 필드가 없어 '첫날'을 정확히 못 가린다) — 2026-10-09 사용자 확정 */
export const US_NEW_LISTING_DAYS = 7

export interface UsMover {
  symbol: string; name: string; nameEng: string | null; exchange: string | null
  price: number | null; changePct: number | null
  marketCapUsd: number | null
  listedAt: string | null
  industry: string | null
  fund: boolean   // 원천 업종이 '폐쇄형 펀드'(목록에 ETF 는 없지만 펀드가 섞인다)
  adr: boolean    // 원천 이름이 'ADR' 로 끝난다 — 다른 나라 회사가 미국 시장에 올린 주식(TSMC ADR · SK하이닉스 ADR)
  /** 주식 종류를 합친 줄에만 — 합친 심볼들(대표 먼저). marketCapUsd 는 이 종류들의 합이다 */
  classes?: string[]
}

// 주식 종류 표기 — 원천 영문 이름 끝의 'Class A'('Alphabet Inc. Class A' · 'Berkshire Hathaway Inc Class B')
const CLASS_RE = /\s+Class\s+[A-Z]$/i

/** 같은 회사의 주식 종류(Class A · C …)를 한 줄로 — 원천 시총은 **종류별**이라 따로 두면 회사가 실제보다 작아 보인다.
 *  실측 2026-11-29: 알파벳 A 1.846조 + C 1.520조 = 3.366조(야후의 회사 전체 3.38조와 일치) → 5위 · 10위가 아니라 4위다. 버크셔 B 0.815 + A 0.419 = 1.234조(야후 1.234조).
 *  대표 = 먼저 나온(시총이 큰) 종류 — 가격 · 등락 · 심볼은 그 종류 것. 영문 이름에서 'Class X' 를 뗀 나머지가 통째로 같을 때만 같은 회사로 본다.
 *  원천 목록 밖에 있는 종류는 더하지 못한다(그 줄은 이름에 'Class X' 가 남아 한 종류뿐임이 드러난다). 합친 뒤 시총 순으로 다시 줄 세운다 */
export function mergeShareClasses(rows: UsMover[]): UsMover[] {
  const out: UsMover[] = []
  const at = new Map<string, number>()
  for (const r of rows) {
    const key = r.nameEng && CLASS_RE.test(r.nameEng) ? r.nameEng.replace(CLASS_RE, '').trim().toLowerCase() : null
    const i = key == null ? undefined : at.get(key)
    if (key == null || i === undefined) { if (key != null) at.set(key, out.length); out.push(r); continue }
    const head = out[i]
    out[i] = {
      ...head, name: head.name.replace(CLASS_RE, ''),
      marketCapUsd: (head.marketCapUsd ?? 0) + (r.marketCapUsd ?? 0),
      classes: [...(head.classes ?? [head.symbol]), r.symbol],
    }
  }
  return out.sort((a, b) => (b.marketCapUsd ?? 0) - (a.marketCapUsd ?? 0))
}

/** stock.naver.com/api/foreign/market/stock/global → 거른 뒤 limit 개. nowMs 는 상장 직후 판정 기준.
 *  mergeClasses = 시가총액 순위용: 같은 회사의 주식 종류를 합쳐 다시 줄 세운 뒤 limit 개 */
export function parseUsMovers(json: unknown, nowMs: number, limit = 10,
  opts: { minCapUsd?: number; newListingDays?: number; mergeClasses?: boolean } = {}): MoverList<UsMover> | null {
  if (!Array.isArray(json)) return null
  const minCap = opts.minCapUsd ?? US_MIN_CAP_USD
  const newDays = opts.newListingDays ?? US_NEW_LISTING_DAYS
  const filtered = { smallCap: 0, newListing: 0, rightsUnits: 0 }
  const items: UsMover[] = []
  for (const s of json as Record<string, unknown>[]) {
    const raw = typeof s?.symbolCode === 'string' ? s.symbolCode.trim() : null
    if (!raw) continue
    const nameEng = typeof s.englishCodeName === 'string' ? s.englishCodeName.trim() : null
    const isClass = nameEng != null && CLASS_RE.test(nameEng)
    // 'PNAQ RT'·'VACI U' — 스팩 권리·유닛·워런트는 보통주가 아니다(원천 심볼에 공백 + 접미사).
    //   단 'BRK B'(Berkshire Hathaway Inc Class B)처럼 이름이 주식 종류로 끝나면 보통주다 — 전엔 버크셔가 권리·유닛으로 세어져 빠졌다
    if (/\s/.test(raw) && !isClass) { filtered.rightsUnits++; continue }
    const symbol = raw.replace(/\s+/g, '-')   // 'BRK B' → 'BRK-B'(앱의 시세 · 종목 화면이 쓰는 표기)
    const listedAt = typeof s.listedAt === 'string' ? s.listedAt : null
    const lt = listedAt ? Date.parse(listedAt) : NaN
    if (Number.isFinite(lt) && nowMs - lt < newDays * 86_400_000) { filtered.newListing++; continue }
    const cap = num(s.marketValue)
    if (cap == null || cap < minCap) { filtered.smallCap++; continue }
    if (!opts.mergeClasses && items.length >= limit) continue   // 합칠 땐 끝까지 모아야 뒤쪽 종류를 더할 수 있다
    const ex = (s.stockExchangeType as { code?: unknown } | undefined)?.code
    const industry = typeof s.reutersIndustryName === 'string' ? s.reutersIndustryName : null
    items.push({
      symbol,
      name: typeof s.koreanCodeName === 'string' && s.koreanCodeName ? s.koreanCodeName : symbol,
      nameEng,
      exchange: typeof ex === 'string' ? ex : null,
      price: num(s.closePrice ?? s.currentPrice), changePct: num(s.fluctuationsRatio),
      marketCapUsd: cap, listedAt, industry, fund: industry === '폐쇄형 펀드',
      adr: nameEng != null && /\bADR$/i.test(nameEng),
    })
  }
  return { items: opts.mergeClasses ? mergeShareClasses(items).slice(0, limit) : items, scanned: (json as unknown[]).length, filtered, marketStatus: null }
}

// ── SPY·QQQ 장중(야후 chart range=1d interval=5m) ──────────────────────────
export interface UsEtfIntraday {
  symbol: string
  price: number; prevClose: number | null; change: number | null; changePct: number | null
  points: IntradayPoint[]
  asOf: string | null                          // 원천 meta.regularMarketTime
  marketStatus: 'OPEN' | 'CLOSED' | null       // 원천 currentTradingPeriod.regular 와 nowMs 비교
}
export function parseYahooIntraday(json: unknown, nowMs: number, max = 90): UsEtfIntraday | null {
  const res = (json as { chart?: { result?: unknown[] } } | null)?.chart?.result?.[0] as Record<string, unknown> | undefined
  const meta = res?.meta as Record<string, unknown> | undefined
  const price = num(meta?.regularMarketPrice)
  if (!meta || price == null) return null
  // previousClose(전 거래일 정규장 종가)를 먼저 — chartPreviousClose 는 휴장 뒤 이틀 전 값이 올 수 있다(코스닥 실사고)
  const prevClose = num(meta.previousClose) ?? num(meta.chartPreviousClose)
  const change = prevClose != null ? price - prevClose : null
  const ts = Array.isArray(res?.timestamp) ? (res!.timestamp as unknown[]) : []
  const quote = ((res?.indicators as { quote?: { close?: unknown[] }[] } | undefined)?.quote?.[0]?.close) ?? []
  const pts: IntradayPoint[] = []
  ts.forEach((t, i) => {
    const sec = num(t); const v = num(quote[i])
    if (sec != null && v != null) pts.push({ t: sec * 1000, v })
  })
  const rmt = num(meta.regularMarketTime)
  const reg = (meta.currentTradingPeriod as { regular?: { start?: unknown; end?: unknown } } | undefined)?.regular
  const st = num(reg?.start), en = num(reg?.end)
  return {
    symbol: typeof meta.symbol === 'string' ? meta.symbol : '',
    price, prevClose, change,
    changePct: prevClose ? (change as number) / prevClose * 100 : null,
    points: downsample(pts, max),
    asOf: rmt != null ? new Date(rmt * 1000).toISOString() : null,
    marketStatus: st != null && en != null ? (nowMs >= st * 1000 && nowMs < en * 1000 ? 'OPEN' : 'CLOSED') : null,
  }
}

// ── 가져오기(서버) ────────────────────────────────────────────────────────
const SRC_MOVERS = 'naver stock.naver.com foreign global(usa)'
const SRC_YF = 'yahoo chart 5m'
const YF_H: HeadersInit = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept: 'application/json',
}

export async function fetchUsMovers(kind: UsMoverKind, limit = 10): Promise<Part<MoverList<UsMover>>> {
  // 상승·하락 1~100위는 대부분 초소형주다(실측: 100개 중 3억 달러↑ 15개) — 100개를 받아 거른다
  //   시가총액은 같은 회사의 주식 종류를 합친다 — 뒤쪽 종류(버크셔 A = 27위)까지 받아야 더할 수 있어 60개
  const size = kind === 'marketValue' ? 60 : 100
  const r = await getJson(`https://stock.naver.com/api/foreign/market/stock/global?nation=usa&tradeType=ALL&orderType=${kind}&startIdx=0&pageSize=${size}`)
  if (!r.ok) return failPart(r.reason, SRC_MOVERS)
  const p = parseUsMovers(r.json, Date.now(), limit, { mergeClasses: kind === 'marketValue' })
  if (!p) return failPart('목록 형식이 다름', SRC_MOVERS)
  return okPart(p, null, SRC_MOVERS)   // 원천 목록에 기준 시각 필드가 없다
}

export async function fetchUsEtfIntraday(symbol: 'SPY' | 'QQQ'): Promise<Part<UsEtfIntraday>> {
  let last = '응답 없음'
  for (const host of ['query1', 'query2'] as const) {
    const r = await getJson(`https://${host}.finance.yahoo.com/v8/finance/chart/${symbol}?range=1d&interval=5m&includePrePost=false`, { headers: YF_H })
    if (!r.ok) { last = r.reason; continue }
    const p = parseYahooIntraday(r.json, Date.now())
    if (p) return okPart({ ...p, symbol }, p.asOf, SRC_YF)
    last = '가격 없음'
  }
  return failPart(last, SRC_YF)
}
