'use client'
// 주문 화면 호가창 — 증권사 매매 화면처럼 [매도 잔량 | 가격 | 매수 잔량] 10단 + 잔량 막대 + 최근 체결. 가격을 누르면 주문표 가격에 들어간다(표시 전용 · 판정은 서버)
import { TK, FS, RAD, SP } from '@/lib/theme'

export interface Level { price: number; volume: number }
export interface Tick { price: number; volume: number | null; timestamp: string }
export interface Book { symbol: string; lastPrice: number | null; timestamp: string | null; asks: Level[]; bids: Level[]; orderbookAt: string | null; orderbookError: string | null; trades: Tick[]; tradesError: string | null }

const ASK_C = TK.blue400, BID_C = TK.red400
const fmtP = (p: number, cur: 'KRW' | 'USD') => (cur === 'USD' ? p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : Math.round(p).toLocaleString('ko-KR'))
const fmtV = (v: number | null) => (v == null ? '—' : v.toLocaleString('ko-KR', { maximumFractionDigits: 4 }))
const hms = (iso: string | null | undefined) => (iso && /T\d{2}:\d{2}:\d{2}/.test(iso) ? iso.slice(11, 19) : '')

export function OrderBook({ book, currency, pickable, onPick }: { book: Book | null; currency: 'KRW' | 'USD'; pickable: boolean; onPick: (p: number) => void }) {
  const asks = book ? [...book.asks].sort((a, b) => b.price - a.price) : []      // 위에서 아래로 비싼 매도호가 → 싼 매도호가
  const bids = book ? [...book.bids].sort((a, b) => b.price - a.price) : []      // 비싼 매수호가 → 싼 매수호가
  const max = Math.max(1, ...asks.map(l => l.volume), ...bids.map(l => l.volume))
  const sumA = asks.reduce((s, l) => s + l.volume, 0), sumB = bids.reduce((s, l) => s + l.volume, 0)
  const last = book?.lastPrice ?? null
  const row = (l: Level, side: 'ask' | 'bid') => {
    const isLast = last != null && Math.abs(l.price - last) < 1e-9
    const pct = `${Math.max(2, (l.volume / max) * 100)}%`
    const bar = (c: string, align: 'left' | 'right') => (
      <span style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: align === 'left' ? 'flex-end' : 'flex-start', height: '100%', padding: `0 ${SP.sm}px` }}>
        <span aria-hidden style={{ position: 'absolute', top: 3, bottom: 3, [align === 'left' ? 'right' : 'left']: 0, width: pct, background: c, opacity: 0.18, borderRadius: RAD.xs }} />
        <span style={{ position: 'relative' }}>{fmtV(l.volume)}</span>
      </span>
    )
    return (
      <button key={`${side}${l.price}`} type="button" disabled={!pickable} onClick={() => onPick(l.price)} aria-label={`${side === 'ask' ? '매도' : '매수'}호가 ${fmtP(l.price, currency)} 잔량 ${fmtV(l.volume)}${pickable ? ' — 누르면 주문 가격에 넣기' : ''}`}
        style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.1fr) minmax(0, 1fr)', alignItems: 'stretch', minHeight: 34, height: 34, padding: 0, border: 'none', borderTop: `1px solid ${TK.bg1}`, background: side === 'ask' ? TK.bg3 : TK.bg5, color: TK.slate200, fontSize: FS.tiny, fontFamily: 'inherit', fontVariantNumeric: 'tabular-nums', cursor: pickable ? 'pointer' : 'default', outline: isLast ? `2px solid ${TK.slate300}` : 'none', outlineOffset: -2 }}>
        {side === 'ask' ? bar(ASK_C, 'left') : <span />}
        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, color: side === 'ask' ? ASK_C : BID_C }}>{fmtP(l.price, currency)}</span>
        {side === 'bid' ? bar(BID_C, 'right') : <span />}
      </button>
    )
  }
  return (
    <section aria-label="호가창" style={{ background: TK.card, border: `1px solid ${TK.border}`, borderRadius: RAD.lg, padding: SP.md, display: 'flex', flexDirection: 'column', gap: SP.sm, minWidth: 0, flex: '1 1 280px' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: SP.sm }}>
        <span style={{ fontSize: FS.body, fontWeight: 800, color: TK.slate100 }}>호가</span>
        <span style={{ fontSize: FS.micro, color: TK.sub }}>{book?.orderbookAt ? `갱신 ${hms(book.orderbookAt)}` : ''}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.1fr) minmax(0, 1fr)', fontSize: FS.micro, color: TK.sub, textAlign: 'center' }}>
        <span>매도 잔량</span><span>가격</span><span>매수 잔량</span>
      </div>
      {!book && <span style={{ fontSize: FS.tiny, color: TK.sub, padding: SP.md, textAlign: 'center' }}>종목을 고르면 호가가 뜹니다.</span>}
      {book && asks.length === 0 && bids.length === 0 && <span style={{ fontSize: FS.tiny, color: TK.sub, padding: SP.md, textAlign: 'center' }}>{book.orderbookError ? `호가를 받지 못했습니다 — ${book.orderbookError}` : '지금은 호가가 없습니다(장이 닫혔을 수 있습니다).'}</span>}
      {(asks.length > 0 || bids.length > 0) && (
        <div style={{ display: 'flex', flexDirection: 'column', borderRadius: RAD.sm, overflow: 'hidden', border: `1px solid ${TK.border}` }}>
          {asks.map(l => row(l, 'ask'))}
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'baseline', gap: SP.sm, padding: `${SP.xs}px 0`, background: TK.bg7, borderTop: `1px solid ${TK.border}`, borderBottom: `1px solid ${TK.border}` }}>
            <span style={{ fontSize: FS.micro, color: TK.sub }}>현재가</span>
            <span style={{ fontSize: FS.lg, fontWeight: 800, color: TK.slate100, fontVariantNumeric: 'tabular-nums' }}>{last == null ? '—' : fmtP(last, currency)}</span>
          </div>
          {bids.map(l => row(l, 'bid'))}
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.1fr) minmax(0, 1fr)', alignItems: 'center', minHeight: 30, fontSize: FS.micro, fontVariantNumeric: 'tabular-nums', background: TK.bg7, borderTop: `1px solid ${TK.border}`, textAlign: 'center' }}>
            <span style={{ color: ASK_C, fontWeight: 700 }}>{fmtV(sumA)}</span><span style={{ color: TK.sub }}>잔량 합계</span><span style={{ color: BID_C, fontWeight: 700 }}>{fmtV(sumB)}</span>
          </div>
        </div>
      )}
      {pickable && (asks.length > 0 || bids.length > 0) && <span style={{ fontSize: FS.micro, color: TK.sub }}>가격을 누르면 주문표에 지정가로 들어갑니다.</span>}

      <span style={{ fontSize: FS.body, fontWeight: 800, color: TK.slate100, marginTop: SP.xs }}>체결</span>
      {book && book.trades.length === 0 && <span style={{ fontSize: FS.tiny, color: TK.sub }}>{book.tradesError ? `체결을 받지 못했습니다 — ${book.tradesError}` : '오늘 체결이 아직 없습니다.'}</span>}
      {book && book.trades.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', maxHeight: 240, overflowY: 'auto' }}>
          {book.trades.map((t, i) => {
            const older = book.trades[i + 1]
            const c = !older ? TK.slate200 : t.price > older.price ? BID_C : t.price < older.price ? ASK_C : TK.slate200
            return (
              <div key={`${t.timestamp}${i}`} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr)', padding: `${SP.xs}px 0`, borderBottom: `1px solid ${TK.border}`, fontSize: FS.tiny, fontVariantNumeric: 'tabular-nums' }}>
                <span style={{ color: TK.sub }}>{hms(t.timestamp)}</span>
                <span style={{ textAlign: 'right', fontWeight: 700, color: c }}>{fmtP(t.price, currency)}</span>
                <span style={{ textAlign: 'right', color: TK.slate300 }}>{fmtV(t.volume)}</span>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
