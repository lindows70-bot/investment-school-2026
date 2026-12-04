// 토스 Open API 와 통신하는 유일한 곳 — 토큰 단일 비행 · 무효 토큰 1회 재발급 · 계좌 헤더 · 오류 봉투 파싱(서버 전용 · fetch 주입 가능)
//   ⚠️ 토스는 유효 토큰이 클라이언트당 1개다(새로 발급하면 직전 토큰 즉시 무효). 토큰을 쥐는 곳을 이 파일 하나로 둔다.

export const TOSS_BASE = 'https://openapi.tossinvest.com'
export type TossOk<T> = { ok: true; status: number; result: T }
export type TossErr = { ok: false; status: number; code: string; message: string; requestId: string | null }
export type TossRes<T> = TossOk<T> | TossErr
export interface TossCall { method?: 'GET' | 'POST'; path: string; account?: number | string | null; body?: unknown }
type FetchLike = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; cache?: 'no-store' }) => Promise<{ ok: boolean; status: number; headers: { get(k: string): string | null }; json(): Promise<unknown> }>
export interface TossClientDeps { fetchImpl: FetchLike; clientId: string | undefined; clientSecret: string | undefined; now?: () => number; base?: string }
export interface TossClient { call<T>(c: TossCall): Promise<TossRes<T>>; token(): Promise<string | null> }

const REAUTH = new Set(['token-revoked', 'expired-token', 'invalid-token'])

export function createTossClient(deps: TossClientDeps): TossClient {
  const base = deps.base ?? TOSS_BASE
  const now = deps.now ?? Date.now
  let cur: { value: string; exp: number } | null = null
  let issuing: Promise<string | null> | null = null

  async function issue(): Promise<string | null> {
    if (!deps.clientId || !deps.clientSecret) return null
    try {
      const res = await deps.fetchImpl(`${base}/oauth2/token`, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, cache: 'no-store',
        body: new URLSearchParams({ grant_type: 'client_credentials', client_id: deps.clientId, client_secret: deps.clientSecret }).toString(),
      })
      if (!res.ok) return null
      const j = (await res.json()) as { access_token?: unknown; expires_in?: unknown }
      if (typeof j?.access_token !== 'string' || !j.access_token) return null
      cur = { value: j.access_token, exp: now() + (typeof j.expires_in === 'number' ? j.expires_in : 86400) * 1000 }
      return cur.value
    } catch { return null }
  }
  /** 한 번에 하나만 발급한다 — 동시에 둘이 발급하면 서로의 토큰을 끊는다 */
  function fresh(): Promise<string | null> {
    if (!issuing) issuing = issue().finally(() => { issuing = null })
    return issuing
  }
  function token(): Promise<string | null> {
    if (cur && cur.exp > now() + 5 * 60_000) return Promise.resolve(cur.value)
    return fresh()
  }
  /** 실패한 토큰과 지금 토큰이 다르면 누가 이미 갈아 끼운 것 — 다시 발급하지 않는다 */
  function replace(failed: string): Promise<string | null> {
    if (cur && cur.value !== failed) return Promise.resolve(cur.value)
    cur = null
    return fresh()
  }

  async function call<T>(c: TossCall): Promise<TossRes<T>> {
    let t = await token()
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!t) return { ok: false, status: 0, code: 'no-token', message: '토스 토큰을 받지 못했습니다(키 설정 · 허용 IP 확인).', requestId: null }
      const headers: Record<string, string> = { Authorization: `Bearer ${t}` }
      if (c.account != null) headers['X-Tossinvest-Account'] = String(c.account)
      if (c.body !== undefined) headers['Content-Type'] = 'application/json'
      let res: Awaited<ReturnType<FetchLike>>
      try { res = await deps.fetchImpl(base + c.path, { method: c.method ?? 'GET', headers, body: c.body !== undefined ? JSON.stringify(c.body) : undefined, cache: 'no-store' }) }
      catch { return { ok: false, status: 0, code: 'network-error', message: '토스에 연결하지 못했습니다.', requestId: null } }
      const j = (await res.json().catch(() => null)) as { result?: unknown; error?: { requestId?: unknown; code?: unknown; message?: unknown } } | null
      if (res.ok && j && 'result' in j) return { ok: true, status: res.status, result: j.result as T }
      const e = j?.error
      const code = typeof e?.code === 'string' && e.code ? e.code : `http-${res.status}`
      const err: TossErr = { ok: false, status: res.status, code, message: typeof e?.message === 'string' && e.message ? e.message : code, requestId: typeof e?.requestId === 'string' ? e.requestId : res.headers.get('x-request-id') }
      if (res.status === 401 && REAUTH.has(code) && attempt === 0) { t = await replace(t); continue }
      return err
    }
    return { ok: false, status: 401, code: 'token-revoked', message: '토스 토큰이 계속 거부됩니다.', requestId: null }
  }
  return { call, token }
}

// 개발 서버의 코드 새로고침에도 토큰 하나를 유지하려고 전역에 둔다
const holder = globalThis as unknown as { __tossClient?: TossClient }
export function tossClient(): TossClient {
  return (holder.__tossClient ??= createTossClient({ fetchImpl: (url, init) => fetch(url, init), clientId: process.env.TOSS_API_KEY, clientSecret: process.env.TOSS_SECRET_KEY }))
}
