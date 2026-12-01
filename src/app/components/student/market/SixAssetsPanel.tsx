'use client'
// 시장 화면 '6대 자산' 탭 — 오늘의 한 줄 · ① 자산 날씨(카드) · ② 1년 레이스 · ③ 회전 지도 · ④ 관계도 · ⑤ 교과서 vs 요즘 · ⑥ 계절 나침반 · ⑦ 오늘의 힌트
//   원천 /api/six-assets(계산은 lib/sixAssets — 화면은 표시만). 부동산 · 외환은 한국 쪽이 위 줄(사용자 결정 2026-12-01: 주 관심사는 한국 아파트 · 원/달러).
//   ⛔ 사라/팔라를 말하지 않는다 — 힌트는 판에 있는 값을 문장으로 옮긴 것뿐이다. 못 가져온 줄은 '못 가져옴'(0% 로 꾸미지 않는다).
import { useState } from 'react'
import { TK, FS, RAD, SP } from '@/lib/theme'
import { usd, won, points, fxWon, pct, upDown } from '@/lib/studentFormat'
import { viewOf } from '@/lib/marketScreen'
import type { Part } from '@/lib/marketBoardShared'
import type { SixAssetsResp } from '@/app/api/six-assets/route'
import { WEATHER_KO, CLOCK, CLOCK_ORDER, CLOCK_SOURCE, FLAT_M1, FLAT_M3, corrWord, rText, type RowKey, type SixRow, type SixFoot, type FootKey, type Weather } from '@/lib/sixAssets'
import { useJson } from '@/app/components/student/useJson'
import { card, CardHead, noteStyle } from '@/app/components/student/home/homeUi'
import { RangeTabs, Pending } from './marketUi'
import { RaceChart, RotationMap, RelationWeb, type ChartRow } from './SixAssetsCharts'

type Period = 'w1' | 'm1' | 'm3' | 'y1'
const PERIODS: { key: Period; label: string }[] = [{ key: 'w1', label: '1주' }, { key: 'm1', label: '1달' }, { key: 'm3', label: '3달' }, { key: 'y1', label: '1년' }]
const SLOW_LABEL: Record<Period, string> = { w1: '1주', m1: '4주', m3: '13주', y1: '52주' }

/** 자산 구분색(토큰만 · 색각 구분 검사 통과 — docs/six-assets) · 한국 쪽은 같은 자산 색의 점선 */
const COLOR: Record<RowKey, string> = {
  krstock: TK.purple500, stock: TK.purple500, bond: TK.teal400, reit: TK.pink500, apt: TK.pink500, commodity: TK.lime400,
  gold: TK.yellow500, silver: TK.slate300, crypto: TK.btcOrange, dxy: TK.slate200, usdkrw: TK.slate200,
}
const TILES: { name: string; rows: RowKey[]; foot: FootKey | null; note?: string }[] = [
  { name: '주식', rows: ['krstock', 'stock'], foot: null, note: '코스피는 한국 시간, 미국 주식은 뉴욕 시간 마감 기준이에요(날짜가 하루 다를 수 있어요)' },
  { name: '채권', rows: ['bond'], foot: 'ktb10' },
  { name: '부동산', rows: ['apt', 'reit'], foot: 'aptSeoul' },
  { name: '원자재', rows: ['commodity', 'gold', 'silver'], foot: 'wti' },
  { name: '암호화폐', rows: ['crypto'], foot: 'upbitBtc' },
  { name: '외환', rows: ['usdkrw', 'dxy'], foot: null, note: '원/달러가 내리면 = 원화 강세(한국에서 달러를 싸게 산다)' },
]
const CHART_KEYS: RowKey[] = ['krstock', 'stock', 'bond', 'reit', 'apt', 'commodity', 'crypto', 'dxy', 'usdkrw']   // 금 · 은은 카드에만(선 10개면 레이스가 읽히지 않는다)
const WEB_SHORT: Partial<Record<RowKey, string>> = { stock: '주식', crypto: '비트코인', commodity: '원자재', bond: '채권', dxy: '달러', reit: '리츠' }

const ok = <T,>(p: Part<T> | undefined): T | null => (p && p.ok ? p.data : null)
const priceText = (r: SixRow) => (r.unit === 'usd' ? usd(r.last) : r.unit === 'krw' ? fxWon(r.last) : points(r.last))
const footPrice = (f: SixFoot) => (f.last == null ? '' : f.unit === 'usd' ? usd(f.last) : f.unit === 'krw' ? won(f.last) : points(f.last))

function WeatherIcon({ w }: { w: Weather }) {
  const common = { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
  if (w === 'sun') return <svg {...common}><circle cx="12" cy="12" r="4.5" /><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" /></svg>
  if (w === 'clear') return <svg {...common}><circle cx="8.5" cy="8.5" r="3.2" /><path d="M8.5 2.5v1.4M2.5 8.5h1.4M4.3 4.3l1 1M12.7 4.3l-1 1" /><path d="M9.5 19.5h8a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.4 1.3A2.9 2.9 0 0 0 9.5 19.5z" /></svg>
  if (w === 'fade') return <svg {...common}><path d="M15.5 4.5a3.4 3.4 0 0 1 3.9 3.4" /><path d="M6.5 19.5h10a4 4 0 0 0 .5-8 5.8 5.8 0 0 0-11 1.5A3.3 3.3 0 0 0 6.5 19.5z" /></svg>
  if (w === 'flat') return <svg {...common}><path d="M6.5 18.5h10a4 4 0 0 0 .5-8 5.8 5.8 0 0 0-11 1.5A3.3 3.3 0 0 0 6.5 18.5z" /></svg>
  return <svg {...common}><path d="M6.5 15h10a4 4 0 0 0 .5-8 5.8 5.8 0 0 0-11 1.5A3.3 3.3 0 0 0 6.5 15z" /><path d="M8 18l-1 2.5M12 18l-1 2.5M16 18l-1 2.5" /></svg>
}

function LegendLine({ color, kr }: { color: string; kr: boolean }) {
  return <svg width={18} height={8} viewBox="0 0 18 8" aria-hidden style={{ flexShrink: 0 }}><line x1={1} y1={4} x2={17} y2={4} stroke={color} strokeWidth={3} strokeLinecap="round" strokeDasharray={kr ? '5 4' : undefined} /></svg>
}

function Spark({ race, color, kr, h, label }: { race: number[] | null; color: string; kr: boolean; h: number; label: string }) {
  if (!race || race.length < 2) return <span style={noteStyle()}>1년 흐름을 그릴 자료가 모자라요</span>
  const mn = Math.min(...race), mx = Math.max(...race)
  const d = race.map((v, i) => `${i ? 'L' : 'M'}${(i * 200 / (race.length - 1)).toFixed(1)} ${(3 + (mx - v) / (mx - mn || 1) * (h - 6)).toFixed(1)}`).join(' ')
  return (
    <svg viewBox={`0 0 200 ${h}`} preserveAspectRatio="none" role="img" aria-label={label} style={{ width: '100%', height: h, display: 'block' }}>
      <path d={d} fill="none" stroke={color} strokeWidth={2} strokeDasharray={kr ? '5 4' : undefined} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  )
}

function TileRow({ part, keyName, period, first, pair }: { part: Part<SixRow> | undefined; keyName: RowKey; period: Period; first: boolean; pair: boolean }) {
  const r = ok(part)
  const wrap = { display: 'flex', flexDirection: 'column', gap: SP.xs + 2, paddingTop: first ? 0 : SP.md, borderTop: first ? 'none' : `1px solid ${TK.border}`, minWidth: 0 } as const
  if (!r) return <div style={wrap}><span style={noteStyle(TK.amber400)}>{part && !part.ok ? '이 줄은 지금 못 가져왔어요.' : '불러오는 중…'}</span></div>
  const v = r[period], pl = r.slow ? SLOW_LABEL[period] : PERIODS.find(p => p.key === period)?.label
  return (
    <div style={wrap}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: SP.sm, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: SP.sm, minWidth: 0 }}>
          <LegendLine color={COLOR[keyName]} kr={!!r.kr} />
          <span style={{ fontSize: FS.body, fontWeight: 700, color: TK.slate200, whiteSpace: 'nowrap' }}>{r.name}</span>
          <span style={{ fontSize: FS.tiny, color: TK.sub, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.rep}</span>
        </div>
        {r.weather && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: SP.xs, flexShrink: 0, color: TK.slate200 }}>
            <WeatherIcon w={r.weather} />
            <span style={{ fontSize: FS.tiny, fontWeight: 700 }}>{WEATHER_KO[r.weather]}</span>
          </span>
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: SP.sm, flexWrap: 'wrap' }}>
        <span style={{ fontSize: pair ? FS.xl : FS.h2, fontWeight: 800, letterSpacing: '-0.03em', color: upDown(v), fontVariantNumeric: 'tabular-nums' }}>{v == null ? '—' : pct(v)}</span>
        <span style={{ fontSize: FS.tiny, color: TK.slate300 }}>{pl} · 지금 {priceText(r)}</span>
      </div>
      <Spark race={r.race} color={COLOR[keyName]} kr={!!r.kr} h={pair ? 30 : 40} label={`${r.name} 1년 흐름`} />
      <span style={{ fontSize: FS.tiny, color: TK.sub }}>
        {r.slow ? '4주' : '1달'} <b style={{ color: upDown(r.m1) }}>{r.m1 == null ? '—' : pct(r.m1)}</b> · {r.slow ? '13주' : '3달'} <b style={{ color: upDown(r.m3) }}>{r.m3 == null ? '—' : pct(r.m3)}</b>
      </span>
    </div>
  )
}

export default function SixAssetsPanel() {
  const res = useJson<SixAssetsResp>('/api/six-assets')
  const [period, setPeriod] = useState<Period>('m1')
  const view = viewOf<SixAssetsResp, SixAssetsResp>(res, d => ({ ok: true, data: d, asOf: null }))
  if (view.kind !== 'ok') {
    return (
      <section aria-label="6대 자산" style={{ ...card, display: 'flex', flexDirection: 'column', gap: SP.sm }}>
        <CardHead title="6대 자산 현황판" />
        <Pending view={view} loading="6대 자산을 불러오는 중…" fail="6대 자산을 못 가져왔어요." onRetry={res.reload} retryLabel="6대 자산 다시 불러오기" />
      </section>
    )
  }
  const d = view.data
  const row = (k: RowKey) => ok(d.rows?.[k])
  const corr = ok(d.corr), textbook = ok(d.textbook), season = ok(d.season)
  const counts: Record<Weather, number> = { sun: 0, clear: 0, flat: 0, fade: 0, rain: 0 }
  for (const k of Object.keys(d.rows ?? {}) as RowKey[]) { const w = row(k)?.weather; if (w) counts[w]++ }
  const chartRows: ChartRow[] = CHART_KEYS.flatMap(k => {
    const r = row(k); if (!r) return []
    return [{ key: k, name: r.name, color: COLOR[k], kr: !!r.kr, race: r.race, trail: r.trail, m3Name: r.slow ? '13주' : '3달', m1Name: r.slow ? '4주' : '1달' }]
  })
  const asOfUs = row('stock')?.lastDate, asOfKr = row('krstock')?.lastDate, asOfApt = row('apt')?.lastDate
  const hereOf = (q: string) => [season?.us === q ? '미국' : null, season?.kr === q ? '한국' : null].filter(Boolean).join(' · ')
  const krClock = season && season.kr !== 'shoulder' ? CLOCK[season.kr] : null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: SP.lg }}>
      {/* 오늘의 한 줄 */}
      <section aria-label="오늘의 한 줄" style={{ ...card, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: `${SP.md}px ${SP.lg}px` }}>
        <p style={{ margin: 0, fontSize: FS.lg, fontWeight: 700, color: TK.slate100, flex: '999 1 320px', minWidth: 0, lineHeight: 1.5 }}>{d.headline}</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: SP.sm, flex: '1 1 auto' }}>
          {(['sun', 'clear', 'flat', 'fade', 'rain'] as Weather[]).map(w => (
            <span key={w} style={{ display: 'inline-flex', alignItems: 'center', gap: SP.xs, height: 32, padding: `0 ${SP.md}px`, borderRadius: RAD.pill, border: `1px solid ${TK.line1}`, fontSize: FS.tiny, color: TK.slate300, whiteSpace: 'nowrap' }}>
              {WEATHER_KO[w]} <b style={{ color: TK.slate100 }}>{counts[w]}</b>
            </span>
          ))}
        </div>
      </section>

      {/* ① 자산 날씨 */}
      <section aria-label="자산 날씨" style={{ display: 'flex', flexDirection: 'column', gap: SP.md }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: SP.sm }}>
          <h2 style={{ margin: 0, fontSize: FS.xl, fontWeight: 700, color: TK.slate100 }}>자산 날씨</h2>
          <RangeTabs label="등락 기간" options={PERIODS} value={period} onChange={setPeriod} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))', gap: SP.lg }}>
          {TILES.map(t => {
            const f = t.foot ? ok(d.foot?.[t.foot]) : null
            const footText = t.foot
              ? (f ? [`${f.name} ${footPrice(f)}`.trim(), f.a != null ? `${f.aName} ${pct(f.a)}` : null, f.b != null ? `${f.bName} ${pct(f.b)}` : null].filter(Boolean).join(' · ') : '한국 쪽 값을 못 가져왔어요.')
              : t.note
            return (
              <article key={t.name} aria-label={t.name} style={{ ...card, display: 'flex', flexDirection: 'column', gap: SP.md }}>
                <span style={{ fontSize: FS.lg, fontWeight: 800, color: TK.slate100 }}>{t.name}</span>
                {t.rows.map((k, i) => <TileRow key={k} part={d.rows?.[k]} keyName={k} period={period} first={i === 0} pair={t.rows.length > 1} />)}
                <p style={{ margin: 0, paddingTop: SP.sm, borderTop: `1px solid ${TK.border}`, fontSize: FS.tiny, color: TK.slate300 }}>{footText}</p>
              </article>
            )
          })}
        </div>
        <p style={{ margin: 0, ...noteStyle() }}>
          날씨는 고른 기간과 상관없이 최근 1달 · 3달로 정해요 — 둘 다 오르면 맑음, 3달은 내렸는데 1달이 오르면 갬, 3달은 올랐는데 1달이 내리면 흐려짐, 둘 다 내리면 비,
          3달 ±{FLAT_M3}% · 1달 ±{FLAT_M1}% 안이면 흐림(제자리). 아파트는 주간 지수라 1달 = 4주 · 3달 = 13주로 재고, 천천히 움직이는 지수라 흐림 기준은 쓰지 않아요.
        </p>
      </section>

      {/* ② 1년 레이스 */}
      <section aria-label="1년 레이스" style={{ ...card, display: 'flex', flexDirection: 'column', gap: SP.md }}>
        <CardHead title="1년 레이스 — 1년 전에 100을 넣었다면" />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: `${SP.xs}px ${SP.lg}px` }}>
          {[...chartRows].filter(r => r.race).sort((a, b) => (b.race?.at(-1) ?? 0) - (a.race?.at(-1) ?? 0)).map(r => (
            <span key={r.key} style={{ display: 'inline-flex', alignItems: 'center', gap: SP.xs, fontSize: FS.tiny, color: TK.slate300 }}>
              <LegendLine color={r.color} kr={r.kr} />{r.name} <b style={{ color: TK.slate100 }}>{r.race?.at(-1)?.toFixed(1)}</b>
            </span>
          ))}
        </div>
        <RaceChart rows={chartRows} />
        <span style={noteStyle()}>주 단위 마감 가격 · 점선 = 한국 쪽 · 금 · 은은 원자재 카드에 · 1년 성적과 지금 날씨는 다를 수 있어요</span>
      </section>

      {/* ③ 회전 지도 + ④ 관계도 */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: SP.lg, alignItems: 'start' }}>
        <section aria-label="회전 지도" style={{ ...card, display: 'flex', flexDirection: 'column', gap: SP.md }}>
          <CardHead title="회전 지도 — 지금 어느 칸에 있나" />
          <span style={noteStyle()}>가로 = 3달 등락(큰 흐름) · 세로 = 1달 등락(요즘 힘) · 꼬리 = 최근 4주 동안 지나온 길</span>
          <RotationMap rows={chartRows} />
          <span style={noteStyle()}>가운데를 넓게 그린 눈금이에요(크게 움직인 자산과 작게 움직인 자산을 한 판에). 점선 상자 = 흐림(제자리) · 속이 빈 점 = 한국 쪽 · 아파트는 13주 · 4주.</span>
        </section>

        <section aria-label="관계도" style={{ ...card, display: 'flex', flexDirection: 'column', gap: SP.md }}>
          <CardHead title="관계도 — 누가 누구와 같이 움직이나" />
          {corr ? (
            <>
              <span style={noteStyle()}>최근 {corr.days}거래일({corr.from?.slice(5).replace('-', '/')}~{corr.to?.slice(5).replace('-', '/')}) 하루 등락의 상관 · 실선 = 같이 · 점선 = 반대로 · 0.4 이상만 그렸어요</span>
              <RelationWeb pairs={corr.pairs} names={d.names} colors={COLOR} short={WEB_SHORT} />
              <span style={noteStyle()}>한국 아파트는 주간 지수, 코스피는 장이 열리는 시간이 미국과 달라 하루 단위로 짝지으면 어긋나서 이 그림엔 없어요.</span>
              <details style={{ borderTop: `1px solid ${TK.border}`, paddingTop: SP.sm }}>
                <summary style={{ fontSize: FS.tiny, color: TK.slate300, minHeight: 44, display: 'flex', alignItems: 'center', cursor: 'pointer' }}>모든 짝 {corr.pairs.length}개 보기</summary>
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: `0 ${SP.lg}px` }}>
                  {[...corr.pairs].sort((a, b) => Math.abs(b.r ?? 0) - Math.abs(a.r ?? 0)).map(p => (
                    <li key={`${p.a}-${p.b}`} style={{ display: 'flex', justifyContent: 'space-between', gap: SP.sm, fontSize: FS.tiny, color: TK.slate300, padding: `${SP.xs}px 0`, borderBottom: `1px solid ${TK.border}` }}>
                      <span>{d.names[p.a]} · {d.names[p.b]}</span>
                      <span>{p.r == null ? '잴 수 없음' : <><b style={{ color: TK.slate100 }}>{rText(p.r)}</b> {corrWord(p.r)}</>}</span>
                    </li>
                  ))}
                </ul>
              </details>
            </>
          ) : <span style={noteStyle(TK.amber400)}>상관을 지금 못 재요(자료가 모자라요).</span>}
        </section>
      </div>

      {/* ⑤ 교과서 vs 요즘 */}
      {textbook && (
        <section aria-label="교과서와 요즘" style={{ display: 'flex', flexDirection: 'column', gap: SP.md }}>
          <h2 style={{ margin: 0, fontSize: FS.xl, fontWeight: 700, color: TK.slate100 }}>교과서 관계, 요즘도 맞을까?</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 240px), 1fr))', gap: SP.lg }}>
            {textbook.map(b => (
              <article key={b.id} style={{ ...card, display: 'flex', flexDirection: 'column', gap: SP.sm }}>
                <span style={noteStyle()}>교과서</span>
                <p style={{ margin: 0, fontSize: FS.body, fontWeight: 700, color: TK.slate100 }}>{b.rule}</p>
                {b.r == null ? <span style={noteStyle(TK.amber400)}>요즘 값을 못 쟀어요.</span> : (
                  <>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: SP.sm, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: FS.xl, fontWeight: 800, color: TK.slate100 }}>{rText(b.r)}</span>
                      <span style={{ fontSize: FS.tiny, color: TK.slate300 }}>요즘 30일 · {b.word}</span>
                    </div>
                    <span style={{ alignSelf: 'flex-start', padding: `${SP.xs}px ${SP.md}px`, borderRadius: RAD.pill, border: `1px solid ${TK.line4}`, fontSize: FS.tiny, fontWeight: 700, color: TK.slate100 }}>{b.verdict}</span>
                  </>
                )}
                <p style={{ margin: 0, ...noteStyle() }}>{b.note}</p>
              </article>
            ))}
          </div>
          <span style={noteStyle()}>상관 말 — 0.2 미만 거의 무관 · 0.4 미만 약하게 · 0.7 미만 뚜렷하게 · 그 이상 강하게</span>
        </section>
      )}

      {/* ⑥ 계절 나침반 */}
      <section aria-label="계절 나침반" style={{ ...card, display: 'flex', flexDirection: 'column', gap: SP.md }}>
        <CardHead title="계절 나침반 — 교과서는 어느 자산을 고를까" />
        {season ? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 200px), 1fr))', gap: SP.md }}>
              {CLOCK_ORDER.map(q => {
                const c = CLOCK[q], here = hereOf(q)
                return (
                  <div key={q} style={{ borderRadius: RAD.md, padding: SP.md, border: here ? `2px solid ${TK.slate300}` : `1px solid ${TK.border}`, background: here ? TK.bg7 : TK.bg3, display: 'flex', flexDirection: 'column', gap: SP.xs }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: SP.sm }}>
                      <span style={{ fontSize: FS.lg, fontWeight: 800, color: TK.slate100 }}>{c.season}</span>
                      {here && <span style={{ fontSize: FS.tiny, fontWeight: 700, color: TK.slate100 }}>{here} 지금</span>}
                    </div>
                    <span style={noteStyle()}>{c.axes}</span>
                    <span style={{ fontSize: FS.body, color: TK.slate300 }}>교과서 1순위 <b style={{ color: TK.slate100 }}>{c.bestKo}</b></span>
                  </div>
                )
              })}
            </div>
            {(season.us === 'shoulder' || season.kr === 'shoulder') && <span style={noteStyle()}>간절기(지표가 엇갈림)인 곳은 칸에 표시하지 않았어요.</span>}
            {krClock && <p style={{ margin: 0, fontSize: FS.body, color: TK.slate300 }}>한국은 <b style={{ color: TK.slate100 }}>{krClock.season}</b> — 교과서 1순위는 {krClock.bestKo}{krClock.best === 'cash' ? '(6대 자산 밖이라 이 판엔 없어요)' : ''}.</p>}
          </>
        ) : <span style={noteStyle(TK.amber400)}>지금 계절 판정을 못 가져왔어요.</span>}
        <span style={{ fontSize: FS.micro, color: TK.sub }}>계절 = 앱 4계절 내비게이터(성장: OECD 경기선행지수 · 물가: 소비자물가) · 교과서 = {CLOCK_SOURCE}의 계절별 1순위 · 부동산 · 암호화폐 · 외환은 이 교과서 표에 자리가 없어요</span>
      </section>

      {/* ⑦ 오늘의 힌트 */}
      {d.hints?.length > 0 && (
        <section aria-label="오늘의 힌트" style={{ ...card, display: 'flex', flexDirection: 'column', gap: SP.md }}>
          <CardHead title={`오늘의 힌트 ${d.hints.length}`} />
          <span style={noteStyle()}>위 판에서 그대로 뽑은 사실이에요 — 사라는 뜻도, 팔라는 뜻도 아니에요.</span>
          <ol style={{ margin: 0, paddingLeft: SP.xl, display: 'flex', flexDirection: 'column', gap: SP.sm, fontSize: FS.body, color: TK.slate200, lineHeight: 1.55 }}>
            {d.hints.map(h => <li key={h.tag}><b>{h.tag}</b> · {h.text}</li>)}
          </ol>
        </section>
      )}

      <footer style={{ display: 'flex', flexDirection: 'column', gap: SP.xs, fontSize: FS.micro, color: TK.sub }}>
        <span>기준 — 미국 {asOfUs ?? '—'} 마감 · 코스피 {asOfKr ?? '—'} · 아파트 {asOfApt ? `${asOfApt.replace('-', '년 ')}주` : '—'} · 금 · 은 = 온스당 선물 가격 · 원/달러 = 야후 파이낸스</span>
        <span>원천 — 야후 파이낸스(미국 · 비트코인 · 달러 인덱스 · 원/달러 · 금 · 은 · 원유) · 네이버(코스피 · 국고채 ETF) · 업비트(원화 비트코인) · 한국부동산원(주간 아파트 매매지수) · 앱 4계절 내비게이터</span>
      </footer>
    </div>
  )
}
