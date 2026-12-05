'use client'
// 💹 토스 주문 창구 — 선생님 PC 전용. 종목 조회 → 주문표 → 확인(길게 누르기) → 내 주문. 판정은 전부 서버의 다섯 문이 하고 이 화면은 보여 주고 입력받을 뿐이다
//   ⛔ 자동 주문 없음 — 주문은 사람이 확인 화면에서 길게 눌러야만 나간다(docs/toss-trading/plan.md)
import { useCallback, useEffect, useState } from 'react'
import { TK, FS, RAD, SP } from '@/lib/theme'
import type { PreviewSummary } from '@/lib/toss/orderFlow'
import { SymbolBar, OrderForm, ConfirmCard, MyOrders, card, money, type Quote, type Account, type Order, type Status, type FormState, type OType } from '@/app/components/trade/TradePanels'
import { OrderBook, type Book } from '@/app/components/trade/OrderBook'
import { PriceChart } from '@/app/components/trade/PriceChart'

type Res<T> = { ok: true; data: T } | { ok: false; error: string; message: string; retryable: boolean }
const JSON_POST = { method: 'POST', headers: { 'Content-Type': 'application/json' } } as const

/** 이 PC 의 앱 서버 호출. unknownOnNetwork — 요청이 서버에 닿았는지 모를 때(주문 보내기) 다시 보낼 수 있게 표시한다 */
async function api<T>(url: string, init?: RequestInit, unknownOnNetwork = false): Promise<Res<T>> {
  try {
    const r = await fetch(url, { cache: 'no-store', ...init })
    const j = await r.json().catch(() => null) as (T & { error?: string; message?: string; retryable?: boolean }) | null
    if (r.ok && j) return { ok: true, data: j }
    return { ok: false, error: j?.error ?? `http-${r.status}`, message: j?.message ?? '요청이 실패했습니다.', retryable: !!j?.retryable }
  } catch {
    return { ok: false, error: 'network', message: unknownOnNetwork ? '응답을 받지 못했습니다 — 접수됐는지 알 수 없습니다. 미체결 목록을 확인하고, 없으면 다시 보내세요(중복 주문이 되지 않습니다).' : '이 PC 의 앱 서버에 연결하지 못했습니다.', retryable: unknownOnNetwork }
  }
}
/** 탭이 보일 때만 ms 간격으로 되풀이 — 돌려주는 함수를 부르면 멈춘다 */
function startPoll(run: (alive: () => boolean) => Promise<void>, ms: number): () => void {
  let alive = true; let timer: ReturnType<typeof setTimeout> | null = null
  const loop = async () => {
    if (!alive) return
    if (document.visibilityState === 'visible') await run(() => alive)
    if (alive) timer = setTimeout(loop, ms)
  }
  loop()
  return () => { alive = false; if (timer) clearTimeout(timer) }
}

function Notice({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div style={{ maxWidth: 560, margin: '0 auto', padding: SP.xl }}>
      <section style={card}>
        <h1 style={{ margin: 0, fontSize: FS.xl, fontWeight: 800, color: TK.slate100 }}>{title}</h1>
        {lines.map(l => <p key={l} style={{ margin: 0, fontSize: FS.body, color: TK.slate300, lineHeight: 1.6 }}>{l}</p>)}
      </section>
    </div>
  )
}

export default function TradePage() {
  const [status, setStatus] = useState<Status | null>(null)
  const [statusErr, setStatusErr] = useState(false)
  const [symbolInput, setSymbolInput] = useState('')
  const [symbol, setSymbol] = useState<string | null>(null)
  const [quote, setQuote] = useState<Quote | null>(null)
  const [quoteErr, setQuoteErr] = useState<string | null>(null)
  const [book, setBook] = useState<Book | null>(null)
  const [account, setAccount] = useState<Account | null>(null)
  const [open, setOpen] = useState<Order[] | null>(null)
  const [closed, setClosed] = useState<Order[] | null>(null)
  const [listErr, setListErr] = useState<string | null>(null)
  const [form, setForm] = useState<FormState>({ side: 'BUY', orderType: 'LIMIT', qty: '', price: '' })
  const [stage, setStage] = useState<'form' | 'confirm' | 'sending' | 'done'>('form')
  const [preview, setPreview] = useState<PreviewSummary | null>(null)
  const [formMsg, setFormMsg] = useState<string | null>(null)
  const [confirmMsg, setConfirmMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [nowMs, setNowMs] = useState(0)
  const ready = !!status?.local && !!status?.owner

  const loadStatus = useCallback(async () => {
    const r = await api<Status>('/api/toss/status')
    if (r.ok) { setStatus(r.data); setStatusErr(false) } else setStatusErr(true)
  }, [])
  const loadOpen = useCallback(async (alive: () => boolean = () => true) => {
    const r = await api<{ orders: Order[] }>('/api/toss/orders?status=OPEN')
    if (!alive()) return
    if (r.ok) { setOpen(r.data.orders); setListErr(null) } else setListErr(r.message)
  }, [])
  const loadSlow = useCallback(async (alive: () => boolean = () => true) => {
    const [a, c] = await Promise.all([api<Account>('/api/toss/account'), api<{ orders: Order[] }>('/api/toss/orders?status=CLOSED')])
    if (!alive()) return
    if (a.ok) setAccount(a.data); else setListErr(a.message)
    if (c.ok) setClosed(c.data.orders)
  }, [])

  useEffect(() => { loadStatus() }, [loadStatus])
  useEffect(() => {
    if (!ready || !symbol) return
    return startPoll(async (alive) => {
      const r = await api<Quote>(`/api/toss/quote?symbol=${encodeURIComponent(symbol)}`)
      if (!alive()) return
      if (r.ok) { setQuote(r.data); setQuoteErr(null) } else setQuoteErr(r.message)
    }, 15000)
  }, [ready, symbol])
  // 호가 · 체결 · 현재가는 1초마다(탭이 보일 때만) — 종목 정보(이름 · 상/하한가 · 환율)는 위에서 15초마다
  useEffect(() => {
    if (!ready || !symbol) return
    return startPoll(async (alive) => {
      const r = await api<Book>(`/api/toss/book?symbol=${encodeURIComponent(symbol)}`)
      if (!alive()) return
      if (r.ok && r.data.symbol === symbol) setBook(r.data)
    }, 1000)
  }, [ready, symbol])
  useEffect(() => { if (!ready) return; return startPoll(loadOpen, 3000) }, [ready, loadOpen])
  useEffect(() => { if (!ready) return; return startPoll(loadSlow, 15000) }, [ready, loadSlow])
  useEffect(() => {
    if (stage !== 'confirm' && stage !== 'sending') return
    const t = setInterval(() => setNowMs(Date.now()), 500)
    return () => clearInterval(t)
  }, [stage])

  const pick = (s: string) => {
    const v = s.trim().toUpperCase()
    if (!v) return
    setSymbolInput(v); setQuote(null); setBook(null); setQuoteErr(null); setFormMsg(null); setSymbol(v)
    setForm(f => ({ ...f, price: '' }))
  }
  const onPreview = async () => {
    if (!quote) return
    setBusy(true); setFormMsg(null)
    const r = await api<PreviewSummary>('/api/toss/orders/preview', { ...JSON_POST, body: JSON.stringify({ symbol: quote.symbol, side: form.side, orderType: form.orderType, quantity: Number(form.qty), price: form.orderType === 'LIMIT' ? Number(form.price) : null }) })
    setBusy(false)
    if (r.ok) { setPreview(r.data); setConfirmMsg(null); setNowMs(Date.now()); setStage('confirm') } else setFormMsg(r.message)
  }
  const onSend = async () => {
    if (!preview || stage !== 'confirm') return
    setStage('sending'); setConfirmMsg(null)
    const r = await api<{ orderId: string }>('/api/toss/orders', { ...JSON_POST, body: JSON.stringify({ ticketId: preview.ticketId }) }, true)
    if (r.ok) { setStage('done'); setForm(f => ({ ...f, qty: '' })) }
    else if (r.retryable) { setStage('confirm'); setConfirmMsg(r.message) }
    else { setStage('form'); setPreview(null); setFormMsg(r.message) }
    loadOpen(); loadStatus(); loadSlow()
  }
  const onCancel = async (id: string) => {
    const r = await api<{ orderId: string }>(`/api/toss/orders/${encodeURIComponent(id)}/cancel`, { method: 'POST' })
    await loadOpen(); loadSlow()
    return r.ok ? null : r.message
  }
  const onModify = async (id: string, body: { orderType: OType; quantity?: number; price?: number }) => {
    const r = await api<{ orderId: string }>(`/api/toss/orders/${encodeURIComponent(id)}/modify`, { ...JSON_POST, body: JSON.stringify(body) })
    await loadOpen()
    return r.ok ? null : r.message
  }

  if (statusErr) return <Notice title="주문 창구를 열지 못했습니다" lines={['이 PC 의 앱 서버에 연결하지 못했습니다. 새로고침해 주세요.']} />
  if (!status) return <Notice title="주문 창구" lines={['확인하는 중입니다…']} />
  if (!status.local) return <Notice title="주문 창구는 선생님 PC 에서만 열립니다" lines={['배포된 웹앱에서는 토스 주문 · 계좌 조회를 하지 않습니다.']} />
  if (!status.owner) return <Notice title="선생님 계정으로 로그인해야 합니다" lines={status.ownerConfigured === false ? ['이 PC 의 .env.local 에 TOSS_OWNER_EMAIL 이 비어 있습니다. 선생님 로그인 메일을 넣고 서버를 다시 켜 주세요.'] : ['토스 계좌 소유자로 등록된 계정만 이 화면을 볼 수 있습니다.']} />

  const secondsLeft = preview ? Math.max(0, Math.ceil((preview.expiresAt - nowMs) / 1000)) : 0
  const used = status.usedTodayKrw ?? null
  // 주문표의 시장가 예상 금액도 호가창과 같은 현재가로 잰다(1초 갱신분이 있으면 그 값)
  const liveQuote: Quote | null = quote && book?.lastPrice != null ? { ...quote, lastPrice: book.lastPrice } : quote
  const pickPrice = (p: number) => { if (stage === 'form') setForm(f => ({ ...f, orderType: 'LIMIT', price: String(p) })) }
  return (
    <div style={{ maxWidth: 1280, margin: '0 auto', padding: SP.lg, display: 'flex', flexDirection: 'column', gap: SP.lg }}>
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: `${SP.sm}px ${SP.lg}px` }}>
        <h1 style={{ margin: 0, fontSize: FS.h2, fontWeight: 800, color: TK.slate100 }}>토스 주문 창구</h1>
        <span style={{ fontSize: FS.tiny, color: TK.sub }}>
          {account ? `계좌 끝자리 ${account.accountLast4} · 매수 가능 ${money(account.buyingPower.krw, 'KRW')} · ${money(account.buyingPower.usd, 'USD')}` : '계좌 불러오는 중…'}
          {used != null && status.limits ? ` · 오늘 ${money(used, 'KRW')} / ${money(status.limits.maxDailyKrw, 'KRW')}` : ''}
        </span>
      </header>
      {!status.tradingEnabled && (
        <p role="status" style={{ margin: 0, padding: `${SP.md}px ${SP.lg}px`, borderRadius: RAD.md, border: `1px solid ${TK.amber400}`, background: TK.bg3, fontSize: FS.body, color: TK.amber400 }}>
          주문 스위치가 꺼져 있습니다 — 지금은 조회만 됩니다(.env.local 의 TOSS_TRADING_ENABLED).
        </p>
      )}
      {status.keysConfigured === false && (
        <p role="alert" style={{ margin: 0, padding: `${SP.md}px ${SP.lg}px`, borderRadius: RAD.md, border: `1px solid ${TK.orange400}`, background: TK.bg3, fontSize: FS.body, color: TK.orange400 }}>토스 키가 설정돼 있지 않습니다(TOSS_API_KEY · TOSS_SECRET_KEY).</p>
      )}
      <SymbolBar quote={quote} lastPrice={book?.lastPrice ?? null} priceAt={book?.timestamp ?? null} error={quoteErr} symbolInput={symbolInput} onSymbolInput={setSymbolInput} onSubmit={() => pick(symbolInput)} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: SP.lg, alignItems: 'flex-start' }}>
        <PriceChart symbol={quote ? symbol : null} currency={quote?.currency ?? 'KRW'} />
        <OrderBook book={book} currency={quote?.currency ?? 'KRW'} pickable={stage === 'form'} onPick={pickPrice} />
        {stage === 'form' && <OrderForm quote={liveQuote} status={status} account={account} form={form} onChange={setForm} busy={busy} error={formMsg} onPreview={onPreview} />}
        {(stage === 'confirm' || stage === 'sending') && preview && (
          <ConfirmCard p={preview} secondsLeft={secondsLeft} sending={stage === 'sending'} message={confirmMsg} onSend={onSend} onBack={() => { setStage('form'); setPreview(null) }} />
        )}
        {stage === 'done' && preview && (
          <section aria-label="주문 접수" style={{ ...card, flex: '1 1 300px' }}>
            <h2 style={{ margin: 0, fontSize: FS.xl, fontWeight: 800, color: TK.slate100 }}>주문이 접수됐습니다</h2>
            <p style={{ margin: 0, fontSize: FS.body, color: TK.slate300, lineHeight: 1.6 }}>{preview.name} {preview.side === 'BUY' ? '매수' : '매도'} {preview.quantity.toLocaleString('ko-KR')}주 — 체결 여부는 아래 내 주문에서 확인하세요.</p>
            <button type="button" onClick={() => { setStage('form'); setPreview(null) }} style={{ minHeight: 48, border: 'none', borderRadius: RAD.sm, background: TK.blue600, color: TK.slate100, fontSize: FS.body, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>새 주문</button>
          </section>
        )}
      </div>
      <MyOrders open={open} closed={closed} account={account} error={listErr} tradingEnabled={status.tradingEnabled} onCancel={onCancel} onModify={onModify} onPick={pick} />
      <footer style={{ fontSize: FS.micro, color: TK.sub, lineHeight: 1.6 }}>
        자동 주문은 없습니다 — 주문 · 정정 · 취소는 이 화면에서 직접 누른 것만 나갑니다. 주문마다 이 PC 의 .toss 폴더에 기록합니다. 시세 · 계좌는 토스증권 Open API(본인 매매 목적).
      </footer>
    </div>
  )
}
