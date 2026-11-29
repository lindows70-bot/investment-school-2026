'use client'
// 미국 시가총액 순위 카드 — 1~10위를 줄로 세우고 줄마다 옆에 가격 흐름선(3개월·1년·5년). 시장 화면 미국 탭(2026-11-29 사용자 요청)
//   순위·시가총액 = /api/market-board/us 의 movers.marketValue(네이버 해외 순위 · 같은 회사의 주식 종류는 합쳐서 한 줄 — lib/usMarketBoard.mergeShareClasses)
//   가격·오늘 등락·흐름선 = /api/stock-price 한 번(종목 화면과 같은 원천). 줄의 가격과 선의 끝점이 어긋나지 않게 순위 원천의 가격은 쓰지 않는다. 카드가 화면에 들어올 때 부른다
//   선 색은 그 기간 등락색(오르면 빨강·내리면 파랑) · 기간 이름은 자료의 실제 간격에서 뽑는다(상장한 지 얼마 안 된 종목은 고른 기간을 다 못 채운다)
import Link from 'next/link'
import { useState } from 'react'
import { TK, FS, SP } from '@/lib/theme'
import { usd, usdBig, pct, upDown } from '@/lib/studentFormat'
import { viewOf, kstParts, ymdDot, type UsBoardResp } from '@/lib/marketScreen'
import type { UsMover } from '@/lib/usMarketBoard'
import type { MoverList } from '@/lib/krMarketBoard'
import { HOLD_RANGES, holdingSeries, periodChangePct, spanLabel, holdingHigh, fromHighPct, type ChartSource, type HoldRange } from '@/lib/studentCharts'
import { useJson, type JsonResult, type JsonState } from '@/app/components/student/useJson'
import { useInView } from '@/app/components/student/useInView'
import { card, CardHead, FailRow, noteStyle } from '@/app/components/student/home/homeUi'
import { RangeTabs, Pending, LinePlot } from './marketUi'

interface PriceRow extends ChartSource { ticker?: unknown; currentPrice?: unknown; changePct?: unknown }
const PLOT_H = 64
const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
const waiting = (s: JsonState) => s === 'loading' || s === 'idle'
const tDay = (t: number) => ymdDot(kstParts(t).ymd) ?? ''
const lineColor = (n: number | null) => (upDown(n) === TK.sub ? TK.slate300 : upDown(n))

function CapRow({ rank, s, row, range, loading }: { rank: number; s: UsMover; row: PriceRow | undefined; range: HoldRange; loading: boolean }) {
  const price = row && isNum(row.currentPrice) && row.currentPrice > 0 ? row.currentPrice : null
  const chg = row && isNum(row.changePct) ? row.changePct : null
  const pts = row ? holdingSeries('US', row, range).pts : []
  const period = periodChangePct(pts)
  const span = spanLabel(pts)
  // 최고 대비 — 이 선(고른 기간)의 최고점에서 지금까지(2026-11-29 사용자 요청: 투자자는 '고점에서 얼마나 빠졌나'를 본다)
  //   선의 점이 아니라 그 기간 봉의 장중 최고가로 잰다 — 주 · 월 단위 선은 사이 고점을 놓쳐 '1년 최고가 3개월 최고보다 낮은' 모순이 생긴다(lib 주석)
  const high = row ? holdingHigh(row, range) : null
  const off = fromHighPct(price, high?.v)
  const atHigh = off != null && Math.abs(off) < 0.05
  return (
    // 줄 위 선은 모든 줄에 — 넓은 화면에선 두 단(1~5 · 6~10)이라 '첫 줄만 빼기'를 하면 둘째 단 맨 위만 선이 생긴다
    <li style={{ display: 'flex', alignItems: 'center', gap: SP.md, minWidth: 0, padding: `${SP.sm}px 0`, borderTop: `1px solid ${TK.border}`, breakInside: 'avoid' }}>
      {/* 왼쪽 칸 54% — 48% 에선 375 폭에서 '마이크로소프트'가 잘렸다(실측: 칸 149px) */}
      <Link href={`/s/stock/${encodeURIComponent(s.symbol)}?m=US&n=${encodeURIComponent(s.name)}`}
        style={{ display: 'flex', alignItems: 'center', gap: SP.sm, flex: '0 1 220px', maxWidth: '54%', minWidth: 0, minHeight: 44, textDecoration: 'none' }}>
        <span style={{ width: SP.lg, flexShrink: 0, fontSize: FS.tiny, color: TK.sub, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>{rank}</span>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
          {/* 이름만 말줄임 · 티커는 항상 보이게 */}
          <span style={{ display: 'flex', alignItems: 'baseline', minWidth: 0, fontSize: FS.body, fontWeight: 700, color: TK.slate100 }}>
            <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
            {s.name !== s.symbol && <span style={{ flexShrink: 0, fontSize: FS.micro, fontWeight: 500, color: TK.sub, marginLeft: SP.xs }}>{s.symbol}</span>}
          </span>
          <span style={{ fontSize: FS.tiny, color: TK.slate300, whiteSpace: 'nowrap' }}>{s.marketCapUsd == null ? '시가총액 모름' : usdBig(s.marketCapUsd)}</span>
          {loading ? <span style={noteStyle()}>시세 불러오는 중…</span>
            : price == null ? <span style={noteStyle(TK.amber400)}>시세 못 가져옴</span>
            : (
              <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: SP.xs, fontSize: FS.tiny, fontVariantNumeric: 'tabular-nums' }}>
                <span style={{ color: TK.slate200, whiteSpace: 'nowrap' }}>{usd(price)}</span>
                {chg != null && <b style={{ color: upDown(chg), whiteSpace: 'nowrap' }}>{pct(chg)}</b>}
              </span>
            )}
        </span>
      </Link>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: '1 1 0', minWidth: 0 }}>
        {pts.length >= 2 ? (
          <>
            <div role="img" aria-label={`${s.name} ${span} 가격 흐름${period == null ? '' : ` ${pct(period)}`}`} style={{ height: PLOT_H, minWidth: 0 }}>
              <LinePlot points={pts} color={lineColor(period)} baseline={pts[0].v} tFmt={tDay} vFmt={usd} a11y={false} area endDot />
            </div>
            <span style={{ fontSize: FS.micro, color: TK.sub, textAlign: 'right', whiteSpace: 'nowrap' }}>
              {span}{period != null && <b style={{ marginLeft: SP.xs, fontSize: FS.tiny, color: upDown(period) }}>{pct(period)}</b>}
            </span>
            {high != null && off != null && (
              <span title={`이 기간 최고가 ${usd(high.v)}`} style={{ fontSize: FS.micro, color: TK.sub, textAlign: 'right', whiteSpace: 'nowrap' }}>
                {atHigh ? '지금이 이 기간 최고' : <>최고 대비<b style={{ marginLeft: SP.xs, fontSize: FS.tiny, color: upDown(off) }}>{pct(off)}</b></>}
              </span>
            )}
          </>
        ) : (
          <span style={{ ...noteStyle(), display: 'flex', alignItems: 'center', justifyContent: 'center', height: PLOT_H, textAlign: 'center' }}>
            {loading ? '흐름선 불러오는 중…' : '흐름선을 못 가져왔어요'}
          </span>
        )}
      </div>
    </li>
  )
}

export default function UsTopCaps({ us }: { us: JsonResult<UsBoardResp> }) {
  const [range, setRange] = useState<HoldRange>('1Y')
  const [ref, seen] = useInView<HTMLElement>()
  const view = viewOf<UsBoardResp, MoverList<UsMover>>(us, d => d.movers.marketValue)
  const items = view.kind === 'ok' ? view.data.items : []
  const prices = useJson<PriceRow[]>(items.length > 0 ? '/api/stock-price' : null,
    { method: 'POST', body: items.map(i => ({ ticker: i.symbol, market: 'US' as const })), enabled: seen })
  const list = prices.state === 'ok' && Array.isArray(prices.data) ? prices.data : []
  const rowOf = (t: string) => list.find(x => typeof x?.ticker === 'string' && x.ticker.toUpperCase() === t.toUpperCase())
  const merged = items.filter(i => i.classes && i.classes.length > 1)
  const hasAdr = items.some(i => i.adr)
  return (
    <section ref={ref} aria-label="미국 시가총액 순위" style={{ ...card, display: 'flex', flexDirection: 'column', gap: SP.sm }}>
      <CardHead title={items.length > 0 ? `미국 시가총액 1~${items.length}위` : '미국 시가총액 순위'}
        extra={<RangeTabs label="흐름선 기간" options={HOLD_RANGES} value={range} onChange={setRange} />} />
      <Pending view={view} loading="순위를 불러오는 중…" fail="시가총액 순위를 못 가져왔어요." onRetry={us.reload} retryLabel="미국 시가총액 순위 다시 불러오기" />
      {view.kind === 'ok' && items.length === 0 && <span style={noteStyle()}>순위 목록이 비어 있어요.</span>}
      {prices.state === 'failed' && <FailRow text="가격과 흐름선을 못 가져왔어요." onRetry={prices.reload} retryLabel="미국 시가총액 순위 가격 다시 불러오기" />}
      {items.length > 0 && (
        // 폭 기준 두 단 — 한 단이 420px 를 채울 수 있을 때만 둘로(1~5위 왼쪽 · 6~10위 오른쪽). 한 단이면 1280 폭에서 흐름선이 758×64 로 납작해진다(실측)
        <ol aria-live="polite" style={{ listStyle: 'none', margin: 0, padding: 0, columns: '420px 2', columnGap: SP.xl }}>
          {items.map((s, i) => <CapRow key={s.symbol} rank={i + 1} s={s} row={rowOf(s.symbol)} range={range} loading={waiting(prices.state)} />)}
        </ol>
      )}
      {items.length > 0 && (
        <>
          <span style={noteStyle()}>회사 크기(시가총액)가 큰 순 · 미국 시장에 상장된 회사 · 선 색은 그 기간 등락(오르면 빨강 · 내리면 파랑) · 점선 = 기간 시작값</span>
          <span style={noteStyle()}>최고 대비 = 고른 기간에 가장 높았던 가격(장중 최고가)에서 지금 가격이 얼마나 내려와 있는지예요.</span>
          {merged.length > 0 && <span style={noteStyle()}>{merged.map(m => `${m.name}(${(m.classes ?? []).join(' · ')})`).join(', ')} — 주식 종류가 여럿이라 합쳐서 한 줄로 셌어요.</span>}
          {hasAdr && <span style={noteStyle()}>ADR = 다른 나라 회사가 미국 시장에 올린 주식이에요.</span>}
          <span style={{ fontSize: FS.micro, color: TK.sub }}>순위 · 시가총액 = 네이버 해외 순위(기준 시각 표시 없음) · 가격 · 흐름선 = 야후 파이낸스</span>
        </>
      )}
    </section>
  )
}
