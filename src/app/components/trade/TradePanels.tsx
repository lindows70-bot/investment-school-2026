'use client'
// 토스 주문 창구의 표시 부품 — 시세(호가) · 주문표 · 확인 카드 · 내 주문. 판정은 전부 서버의 문이 한다(여기는 보여 주고 입력받을 뿐)
import { useState, type CSSProperties, type ReactNode } from 'react'
import { TK, FS, RAD, SP } from '@/lib/theme'
import type { PreviewSummary } from '@/lib/toss/orderFlow'
import { HoldButton } from './HoldButton'

export type Cur = 'KRW' | 'USD'
export type Side = 'BUY' | 'SELL'
export type OType = 'LIMIT' | 'MARKET'
export interface Status { local: boolean; owner: boolean; tradingEnabled: boolean; ownerConfigured?: boolean; keysConfigured?: boolean; limits?: { maxOrderKrw: number; maxDailyKrw: number }; usedTodayKrw?: number | null }
export interface Level { price: number; volume: number }
export interface Quote { symbol: string; name: string; market: string; currency: Cur; lastPrice: number; timestamp: string | null; upperLimitPrice: number | null; lowerLimitPrice: number | null; usdKrw: number | null; suspended: boolean; asks: Level[]; bids: Level[]; orderbookAt: string | null }
export interface Holding { symbol: string; name: string; currency: string; quantity: number | null; lastPrice: number | null; avgPrice: number | null; profitRate: number | null }
export interface Account { accountLast4: string; buyingPower: { krw: number | null; usd: number | null }; holdings: Holding[] }
export interface Order { orderId: string; symbol: string; side: string; orderType: string; status: string; price: number | null; quantity: number | null; currency: string; orderedAt: string; filledQuantity: number | null; avgFilledPrice: number | null }

export const BUY_C = TK.red500, SELL_C = TK.blue500
export const money = (n: number | null | undefined, cur: string): string => n == null || !Number.isFinite(n) ? '—'
  : cur === 'USD' ? `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : `${Math.round(n).toLocaleString('ko-KR')}원`
const qtyText = (n: number | null | undefined) => n == null ? '—' : `${n.toLocaleString('ko-KR')}주`
const hhmm = (iso: string | null | undefined) => (iso && /T\d{2}:\d{2}/.test(iso) ? iso.slice(11, 19) : '')

export const card: CSSProperties = { background: TK.card, border: `1px solid ${TK.border}`, borderRadius: RAD.lg, padding: SP.lg, display: 'flex', flexDirection: 'column', gap: SP.md, minWidth: 0 }
const input: CSSProperties = { height: 44, width: '100%', boxSizing: 'border-box', background: TK.bg3, border: `1px solid ${TK.line1}`, borderRadius: RAD.sm, color: TK.slate100, fontSize: FS.body, padding: `0 ${SP.md}px`, fontFamily: 'inherit' }
const label: CSSProperties = { fontSize: FS.tiny, color: TK.sub }
const h2: CSSProperties = { margin: 0, fontSize: FS.lg, fontWeight: 800, color: TK.slate100 }
const btn = (bg: string, disabled?: boolean): CSSProperties => ({ minHeight: 44, padding: `0 ${SP.lg}px`, border: 'none', borderRadius: RAD.sm, background: disabled ? TK.line1 : bg, color: TK.slate100, fontSize: FS.body, fontWeight: 700, cursor: disabled ? 'not-allowed' : 'pointer', fontFamily: 'inherit' })
const ghost: CSSProperties = { minHeight: 44, padding: `0 ${SP.md}px`, border: `1px solid ${TK.line4}`, borderRadius: RAD.sm, background: 'transparent', color: TK.slate200, fontSize: FS.tiny, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }

function Seg<T extends string>({ options, value, onChange, name }: { options: { v: T; label: string; color?: string }[]; value: T; onChange: (v: T) => void; name: string }) {
  return (
    <div role="group" aria-label={name} style={{ display: 'flex', gap: SP.xs, background: TK.bg3, border: `1px solid ${TK.border}`, borderRadius: RAD.sm, padding: SP.xs }}>
      {options.map(o => {
        const on = o.v === value
        return <button key={o.v} type="button" aria-pressed={on} onClick={() => onChange(o.v)} style={{ flex: 1, minHeight: 44, border: 'none', borderRadius: RAD.xs, background: on ? (o.color ?? TK.bg10) : 'transparent', color: on ? TK.slate100 : TK.sub, fontSize: FS.body, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>{o.label}</button>
      })}
    </div>
  )
}
const Row = ({ k, v, strong }: { k: string; v: ReactNode; strong?: boolean }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', gap: SP.md, alignItems: 'baseline' }}>
    <span style={label}>{k}</span>
    <span style={{ fontSize: strong ? FS.lg : FS.body, fontWeight: strong ? 800 : 600, color: TK.slate100, textAlign: 'right' }}>{v}</span>
  </div>
)

// ── 왼쪽: 종목 · 호가 ──
export function QuotePanel({ quote, error, symbolInput, onSymbolInput, onSubmit, onPickPrice }: { quote: Quote | null; error: string | null; symbolInput: string; onSymbolInput: (v: string) => void; onSubmit: () => void; onPickPrice: (p: number) => void }) {
  return (
    <section aria-label="종목" style={{ ...card, flex: '1 1 300px' }}>
      <h2 style={h2}>종목</h2>
      <form onSubmit={e => { e.preventDefault(); onSubmit() }} style={{ display: 'flex', gap: SP.sm }}>
        <label htmlFor="trade-symbol" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>종목 코드 또는 티커</label>
        <input id="trade-symbol" value={symbolInput} onChange={e => onSymbolInput(e.target.value)} placeholder="005930 또는 AAPL" autoComplete="off" spellCheck={false} style={input} />
        <button type="submit" style={{ ...btn(TK.blue600), flexShrink: 0, whiteSpace: 'nowrap' }}>조회</button>
      </form>
      {error && <p role="alert" style={{ margin: 0, fontSize: FS.tiny, color: TK.orange400 }}>{error}</p>}
      {!quote && !error && <p style={{ margin: 0, fontSize: FS.tiny, color: TK.sub }}>종목 코드(6자리)나 미국 티커를 넣거나, 오른쪽 보유 종목에서 골라 주세요.</p>}
      {quote && (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: SP.xs }}>
            <span style={{ fontSize: FS.lg, fontWeight: 800, color: TK.slate100 }}>{quote.name} <span style={{ fontSize: FS.tiny, fontWeight: 400, color: TK.sub }}>{quote.symbol} · {quote.market}</span></span>
            <span style={{ fontSize: FS.h1, fontWeight: 800, color: TK.slate100, letterSpacing: '-0.03em' }}>{money(quote.lastPrice, quote.currency)}</span>
            <span style={{ fontSize: FS.micro, color: TK.sub }}>토스 시세 · {hhmm(quote.timestamp) || '시각 없음'}{quote.currency === 'USD' && quote.usdKrw ? ` · 환율 ${quote.usdKrw.toLocaleString('ko-KR')}원` : ''}</span>
          </div>
          {quote.suspended && <p role="alert" style={{ margin: 0, fontSize: FS.tiny, color: TK.orange400 }}>거래가 정지됐거나 상장 상태가 아닌 종목입니다.</p>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={label}>호가(누르면 가격에 들어갑니다)</span>
            {quote.asks.length === 0 && quote.bids.length === 0 && <span style={{ fontSize: FS.tiny, color: TK.sub }}>호가를 받지 못했습니다.</span>}
            {[...quote.asks].reverse().map(l => <LevelRow key={`a${l.price}`} l={l} cur={quote.currency} color={SELL_C} tag="매도" onPick={onPickPrice} />)}
            {quote.bids.map(l => <LevelRow key={`b${l.price}`} l={l} cur={quote.currency} color={BUY_C} tag="매수" onPick={onPickPrice} />)}
          </div>
          {(quote.upperLimitPrice != null || quote.lowerLimitPrice != null) && (
            <span style={{ fontSize: FS.micro, color: TK.sub }}>상한가 {money(quote.upperLimitPrice, quote.currency)} · 하한가 {money(quote.lowerLimitPrice, quote.currency)}</span>
          )}
        </>
      )}
    </section>
  )
}
function LevelRow({ l, cur, color, tag, onPick }: { l: Level; cur: Cur; color: string; tag: string; onPick: (p: number) => void }) {
  return (
    <button type="button" onClick={() => onPick(l.price)} aria-label={`${tag} 호가 ${money(l.price, cur)} 잔량 ${l.volume}`}
      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: SP.sm, minHeight: 36, padding: `0 ${SP.sm}px`, border: 'none', borderLeft: `3px solid ${color}`, background: TK.bg3, color: TK.slate200, fontSize: FS.tiny, cursor: 'pointer', fontFamily: 'inherit', fontVariantNumeric: 'tabular-nums' }}>
      <span style={{ color: TK.sub }}>{tag}</span><span style={{ fontWeight: 700 }}>{money(l.price, cur)}</span><span style={{ color: TK.sub }}>{l.volume.toLocaleString('ko-KR')}</span>
    </button>
  )
}

// ── 가운데: 주문표 ──
export interface FormState { side: Side; orderType: OType; qty: string; price: string }
export function OrderForm({ quote, status, account, form, onChange, busy, error, onPreview }: { quote: Quote | null; status: Status; account: Account | null; form: FormState; onChange: (f: FormState) => void; busy: boolean; error: string | null; onPreview: () => void }) {
  const cur: Cur = quote?.currency ?? 'KRW'
  const q = Number(form.qty), p = Number(form.price)
  const ref = form.orderType === 'LIMIT' ? p : quote?.lastPrice ?? 0
  const est = quote && q > 0 && ref > 0 ? q * ref : null
  const estKrw = est == null ? null : cur === 'USD' ? (quote?.usdKrw ? est * quote.usdKrw : null) : est
  const used = status.usedTodayKrw ?? null, maxDaily = status.limits?.maxDailyKrw ?? 0, maxOrder = status.limits?.maxOrderKrw ?? 0
  const left = used == null ? null : Math.max(0, maxDaily - used)
  const held = quote ? account?.holdings.find(h => h.symbol === quote.symbol)?.quantity ?? 0 : 0
  const bp = cur === 'USD' ? account?.buyingPower.usd : account?.buyingPower.krw
  const off = !status.tradingEnabled
  const disabled = off || !quote || busy || !(q > 0) || (form.orderType === 'LIMIT' && !(p > 0))
  return (
    <section aria-label="주문표" style={{ ...card, flex: '1 1 320px' }}>
      <h2 style={h2}>주문표</h2>
      <Seg name="매수 매도" value={form.side} onChange={v => onChange({ ...form, side: v })} options={[{ v: 'BUY', label: '매수', color: BUY_C }, { v: 'SELL', label: '매도', color: SELL_C }]} />
      <Seg name="호가 유형" value={form.orderType} onChange={v => onChange({ ...form, orderType: v })} options={[{ v: 'LIMIT', label: '지정가' }, { v: 'MARKET', label: '시장가' }]} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: SP.xs }}>
        <label htmlFor="trade-qty" style={label}>수량(주)</label>
        <input id="trade-qty" inputMode="numeric" value={form.qty} onChange={e => onChange({ ...form, qty: e.target.value.replace(/[^\d]/g, '') })} placeholder="0" autoComplete="off" style={input} />
      </div>
      {form.orderType === 'LIMIT' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: SP.xs }}>
          <label htmlFor="trade-price" style={label}>가격({cur === 'USD' ? '달러' : '원'})</label>
          <input id="trade-price" inputMode="decimal" value={form.price} onChange={e => onChange({ ...form, price: e.target.value.replace(cur === 'USD' ? /[^\d.]/g : /[^\d]/g, '') })} placeholder="0" autoComplete="off" style={input} />
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: SP.sm, borderTop: `1px solid ${TK.border}`, paddingTop: SP.md }}>
        <Row k={form.orderType === 'MARKET' ? '예상 금액(현재가 기준)' : '주문 금액'} v={est == null ? '—' : <>{money(est, cur)}{cur === 'USD' && estKrw != null ? <span style={{ fontSize: FS.tiny, color: TK.sub, fontWeight: 400 }}> · 약 {money(estKrw, 'KRW')}</span> : null}</>} strong />
        {form.side === 'BUY' ? <Row k="매수 가능 금액" v={money(bp, cur)} /> : <Row k="보유 수량" v={qtyText(held)} />}
        <Row k="1회 상한" v={money(maxOrder, 'KRW')} />
        <Row k="오늘 남은 상한" v={left == null ? '기록을 읽지 못함' : `${money(left, 'KRW')} / ${money(maxDaily, 'KRW')}`} />
        {left != null && maxDaily > 0 && (
          <div aria-hidden style={{ height: 8, background: TK.border, borderRadius: RAD.pill, overflow: 'hidden' }}><div style={{ height: 8, width: `${Math.min(100, (1 - left / maxDaily) * 100)}%`, background: TK.amber400 }} /></div>
        )}
      </div>
      {error && <p role="alert" style={{ margin: 0, fontSize: FS.tiny, color: TK.orange400, lineHeight: 1.5 }}>{error}</p>}
      <button type="button" disabled={disabled} onClick={onPreview} style={{ ...btn(form.side === 'BUY' ? BUY_C : SELL_C, disabled), minHeight: 52, fontSize: FS.lg }}>
        {off ? '주문 스위치 꺼짐 — 조회만' : busy ? '확인하는 중…' : '확인'}
      </button>
      <span style={{ fontSize: FS.micro, color: TK.sub, lineHeight: 1.5 }}>확인을 누르면 주문 내용을 다시 보여 드립니다. 그 화면에서 길게 눌러야 주문이 나갑니다.</span>
    </section>
  )
}

// ── 가운데: 확인 카드 ──
export function ConfirmCard({ p, secondsLeft, sending, message, onSend, onBack }: { p: PreviewSummary; secondsLeft: number; sending: boolean; message: string | null; onSend: () => void; onBack: () => void }) {
  const buy = p.side === 'BUY', expired = secondsLeft <= 0
  return (
    <section aria-label="주문 확인" style={{ ...card, flex: '1 1 320px', border: `2px solid ${buy ? BUY_C : SELL_C}` }}>
      <h2 style={h2}>이 주문을 보낼까요?</h2>
      <span style={{ fontSize: FS.xl, fontWeight: 800, color: TK.slate100 }}>{p.name} <span style={{ fontSize: FS.tiny, fontWeight: 400, color: TK.sub }}>{p.symbol}</span></span>
      <span style={{ fontSize: FS.h2, fontWeight: 800, color: buy ? BUY_C : SELL_C }}>{buy ? '매수' : '매도'} {qtyText(p.quantity)}</span>
      <div style={{ display: 'flex', flexDirection: 'column', gap: SP.sm }}>
        <Row k="호가 유형" v={p.orderType === 'LIMIT' ? '지정가' : '시장가'} />
        <Row k="가격" v={p.orderType === 'LIMIT' ? money(p.price, p.currency) : `시장가(금액은 ${money(p.refPrice, p.currency)} 로 잼)`} />
        <Row k="총액" v={<>{money(p.amountNative, p.currency)}{p.currency === 'USD' ? <span style={{ fontSize: FS.tiny, color: TK.sub, fontWeight: 400 }}> · {money(p.amountKrw, 'KRW')}</span> : null}</>} strong />
        <Row k="예상 수수료" v={p.commissionEst == null ? '받지 못함' : money(p.commissionEst, p.currency)} />
        {buy ? <Row k="매수 가능 금액" v={money(p.buyingPower, p.currency)} /> : <Row k="판매 가능 수량" v={qtyText(p.sellableQuantity)} />}
        <Row k="주문 뒤 오늘 남는 상한" v={money(p.remainingDailyKrw, 'KRW')} />
        <Row k="계좌" v={`끝자리 ${p.accountLast4}`} />
      </div>
      {p.warnings.map(w => <p key={w} style={{ margin: 0, fontSize: FS.tiny, color: TK.amber400, lineHeight: 1.5 }}>{w}</p>)}
      {message && <p role="alert" style={{ margin: 0, fontSize: FS.tiny, color: TK.orange400, lineHeight: 1.5 }}>{message}</p>}
      <span style={{ fontSize: FS.tiny, color: expired ? TK.orange400 : TK.sub }}>{expired ? '확인 시간이 지났습니다. 돌아가서 다시 확인해 주세요.' : `${secondsLeft}초 안에 보내야 합니다.`}</span>
      <HoldButton label={sending ? '보내는 중…' : buy ? '매수 주문 보내기' : '매도 주문 보내기'} color={buy ? BUY_C : SELL_C} disabled={sending || expired} onConfirm={onSend} />
      <button type="button" onClick={onBack} disabled={sending} style={ghost}>돌아가기</button>
    </section>
  )
}

// ── 오른쪽: 내 주문 ──
const STATUS_KO: Record<string, string> = { PENDING: '체결 대기', PARTIAL_FILLED: '부분 체결', PENDING_CANCEL: '취소 대기', PENDING_REPLACE: '정정 대기', FILLED: '체결', CANCELED: '취소', REJECTED: '거부', CANCEL_REJECTED: '취소 거부', REPLACE_REJECTED: '정정 거부', REPLACED: '정정됨' }
export function MyOrders({ open, closed, account, error, tradingEnabled, onCancel, onModify, onPick }: {
  open: Order[] | null; closed: Order[] | null; account: Account | null; error: string | null; tradingEnabled: boolean
  onCancel: (id: string) => Promise<string | null>; onModify: (id: string, body: { orderType: OType; quantity?: number; price?: number }) => Promise<string | null>; onPick: (symbol: string) => void
}) {
  const [mode, setMode] = useState<{ id: string; kind: 'cancel' | 'modify' } | null>(null)
  const [mQty, setMQty] = useState(''), [mPrice, setMPrice] = useState('')
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ id: string; text: string } | null>(null)
  const run = async (id: string, fn: () => Promise<string | null>) => { setBusy(true); const m = await fn(); setBusy(false); setMsg(m ? { id, text: m } : null); if (!m) setMode(null) }
  return (
    <section aria-label="내 주문" style={{ ...card, flex: '1 1 320px' }}>
      <h2 style={h2}>내 주문</h2>
      {error && <p role="alert" style={{ margin: 0, fontSize: FS.tiny, color: TK.orange400 }}>{error}</p>}
      <span style={label}>미체결{open ? ` ${open.length}건` : ''}</span>
      {open == null && !error && <span style={{ fontSize: FS.tiny, color: TK.sub }}>불러오는 중…</span>}
      {open?.length === 0 && <span style={{ fontSize: FS.tiny, color: TK.sub }}>미체결 주문이 없습니다.</span>}
      {open?.map(o => {
        const m = mode?.id === o.orderId ? mode.kind : null, us = o.currency === 'USD'
        return (
          <div key={o.orderId} style={{ display: 'flex', flexDirection: 'column', gap: SP.sm, background: TK.bg3, border: `1px solid ${TK.border}`, borderRadius: RAD.sm, padding: SP.md }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: SP.sm, flexWrap: 'wrap', alignItems: 'baseline' }}>
              <span style={{ fontSize: FS.body, fontWeight: 800, color: TK.slate100 }}><span style={{ color: o.side === 'BUY' ? BUY_C : SELL_C }}>{o.side === 'BUY' ? '매수' : '매도'}</span> {o.symbol}</span>
              <span style={{ fontSize: FS.tiny, color: TK.sub }}>{STATUS_KO[o.status] ?? o.status} · {hhmm(o.orderedAt)}</span>
            </div>
            <span style={{ fontSize: FS.tiny, color: TK.slate300 }}>{o.orderType === 'LIMIT' ? money(o.price, o.currency) : '시장가'} · {qtyText(o.quantity)}{o.filledQuantity ? ` (체결 ${o.filledQuantity.toLocaleString('ko-KR')})` : ''}</span>
            {m == null && (
              <div style={{ display: 'flex', gap: SP.sm }}>
                <button type="button" disabled={!tradingEnabled} onClick={() => { setMsg(null); setMode({ id: o.orderId, kind: 'cancel' }) }} style={{ ...ghost, flex: 1, opacity: tradingEnabled ? 1 : 0.5 }}>취소</button>
                <button type="button" disabled={!tradingEnabled} onClick={() => { setMsg(null); setMQty(o.quantity != null ? String(o.quantity) : ''); setMPrice(o.price != null ? String(o.price) : ''); setMode({ id: o.orderId, kind: 'modify' }) }} style={{ ...ghost, flex: 1, opacity: tradingEnabled ? 1 : 0.5 }}>정정</button>
              </div>
            )}
            {m === 'cancel' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: SP.sm }}>
                <span style={{ fontSize: FS.tiny, color: TK.slate200 }}>이 주문을 취소할까요?</span>
                <div style={{ display: 'flex', gap: SP.sm }}>
                  <button type="button" disabled={busy} onClick={() => run(o.orderId, () => onCancel(o.orderId))} style={{ ...btn(TK.orange400, busy), flex: 1, color: TK.bg1 }}>{busy ? '보내는 중…' : '취소하기'}</button>
                  <button type="button" disabled={busy} onClick={() => setMode(null)} style={{ ...ghost, flex: 1 }}>아니오</button>
                </div>
              </div>
            )}
            {m === 'modify' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: SP.sm }}>
                {!us && (<><label htmlFor={`mq-${o.orderId}`} style={label}>바꿀 수량(주)</label><input id={`mq-${o.orderId}`} inputMode="numeric" value={mQty} onChange={e => setMQty(e.target.value.replace(/[^\d]/g, ''))} style={input} /></>)}
                {us && <span style={{ fontSize: FS.micro, color: TK.sub }}>미국 주식은 가격만 바꿀 수 있습니다.</span>}
                <label htmlFor={`mp-${o.orderId}`} style={label}>바꿀 가격({us ? '달러' : '원'})</label>
                <input id={`mp-${o.orderId}`} inputMode="decimal" value={mPrice} onChange={e => setMPrice(e.target.value.replace(us ? /[^\d.]/g : /[^\d]/g, ''))} style={input} />
                <HoldButton label={busy ? '보내는 중…' : '정정 보내기'} holdMs={1000} color={TK.blue600} disabled={busy || !(Number(mPrice) > 0) || (!us && !(Number(mQty) > 0))}
                  onConfirm={() => run(o.orderId, () => onModify(o.orderId, us ? { orderType: 'LIMIT', price: Number(mPrice) } : { orderType: 'LIMIT', quantity: Number(mQty), price: Number(mPrice) }))} />
                <button type="button" disabled={busy} onClick={() => setMode(null)} style={ghost}>닫기</button>
              </div>
            )}
            {msg?.id === o.orderId && <p role="alert" style={{ margin: 0, fontSize: FS.tiny, color: TK.orange400, lineHeight: 1.5 }}>{msg.text}</p>}
          </div>
        )
      })}

      <span style={{ ...label, marginTop: SP.sm }}>오늘 끝난 주문{closed ? ` ${closed.length}건` : ''}</span>
      {closed?.length === 0 && <span style={{ fontSize: FS.tiny, color: TK.sub }}>오늘 끝난 주문이 없습니다.</span>}
      {closed?.map(o => (
        <div key={o.orderId} style={{ display: 'flex', justifyContent: 'space-between', gap: SP.sm, flexWrap: 'wrap', fontSize: FS.tiny, color: TK.slate300, borderBottom: `1px solid ${TK.border}`, paddingBottom: SP.xs }}>
          <span><span style={{ color: o.side === 'BUY' ? BUY_C : SELL_C, fontWeight: 700 }}>{o.side === 'BUY' ? '매수' : '매도'}</span> {o.symbol} · {qtyText(o.filledQuantity ?? o.quantity)}{o.avgFilledPrice != null ? ` · ${money(o.avgFilledPrice, o.currency)}` : ''}</span>
          <span style={{ color: TK.sub }}>{STATUS_KO[o.status] ?? o.status}</span>
        </div>
      ))}

      <span style={{ ...label, marginTop: SP.sm }}>보유 종목(누르면 왼쪽에 뜹니다)</span>
      {account == null && !error && <span style={{ fontSize: FS.tiny, color: TK.sub }}>불러오는 중…</span>}
      {account?.holdings.length === 0 && <span style={{ fontSize: FS.tiny, color: TK.sub }}>보유 종목이 없습니다.</span>}
      {account?.holdings.map(h => (
        <button key={h.symbol} type="button" onClick={() => onPick(h.symbol)} style={{ display: 'flex', justifyContent: 'space-between', gap: SP.sm, alignItems: 'center', minHeight: 44, padding: `0 ${SP.md}px`, border: `1px solid ${TK.border}`, borderRadius: RAD.sm, background: TK.bg3, color: TK.slate200, fontSize: FS.tiny, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left' }}>
          <span style={{ fontWeight: 700, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.name} <span style={{ color: TK.sub, fontWeight: 400 }}>{h.symbol}</span></span>
          <span style={{ flexShrink: 0, color: TK.slate300 }}>{qtyText(h.quantity)} · {money(h.lastPrice, h.currency)}</span>
        </button>
      ))}
    </section>
  )
}
