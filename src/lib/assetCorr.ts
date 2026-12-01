// 자산 사이 상관 SSOT — 피어슨 상관 · 공통 거래일 하루 등락(상관 레이더와 6대 자산 현황판이 같은 계산을 쓴다 · 순수 함수)
//   2026-12-01: 상관 레이더 라우트 안에만 있던 pearson 을 꺼냈다 — 같은 짝을 두 화면이 다른 공식으로 재면 값이 갈린다(제2원칙).

/** 피어슨 상관 — 표본 20 미만이거나 한쪽이 평평하면 null, 결과는 [−1, 1] 로 자른다 */
export function pearson(x: number[], y: number[]): number | null {
  const n = Math.min(x.length, y.length)
  if (n < 20) return null
  let sx = 0, sy = 0
  for (let i = 0; i < n; i++) { sx += x[i]; sy += y[i] }
  const mx = sx / n, my = sy / n
  let cov = 0, vx = 0, vy = 0
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mx, dy = y[i] - my
    cov += dx * dy; vx += dx * dx; vy += dy * dy
  }
  if (vx <= 0 || vy <= 0) return null
  const r = cov / Math.sqrt(vx * vy)
  return Math.max(-1, Math.min(1, r))
}

export interface CommonReturns {
  returns: number[][]        // 입력 순서대로 각 계열의 하루 등락(소수) — 길이 = days
  days: number
  from: string | null        // 첫 등락의 '전날'(창의 시작 날짜)
  to: string | null          // 마지막 날짜
}

/** 모든 계열에 값이 있는 날만 골라 최근 window 개의 하루 등락을 만든다(날짜 문자열 'YYYY-MM-DD' 정렬).
 *  diff = true 인 계열은 비율이 아니라 차이(금리처럼 수준 자체가 %인 값 — 10년물 금리의 하루 변화) */
export function commonReturns(maps: Map<string, number>[], window: number, diff: boolean[] = []): CommonReturns {
  if (!maps.length) return { returns: [], days: 0, from: null, to: null }
  const common = Array.from(maps[0].keys()).filter(d => maps.every(m => m.has(d))).sort()
  const dates = common.slice(-(window + 1))
  if (dates.length < 2) return { returns: maps.map(() => []), days: 0, from: null, to: null }
  const returns = maps.map((m, k) => dates.slice(1).map((d, i) => {
    const p0 = m.get(dates[i]) as number, p1 = m.get(d) as number
    return diff[k] ? p1 - p0 : (p1 - p0) / p0
  }))
  return { returns, days: dates.length - 1, from: dates[0], to: dates[dates.length - 1] }
}
