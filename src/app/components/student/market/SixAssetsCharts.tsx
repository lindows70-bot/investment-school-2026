'use client'
// 6대 자산 탭의 그림 세 개 — 1년 레이스(선) · 회전 지도(사분면 + 4주 꼬리) · 관계도(6각형 상관). 값은 /api/six-assets 그대로, 그리기만 한다
//   상자 폭을 재서 그 픽셀 그대로 그린다(viewBox 를 줄이면 폰 375 에서 글자가 4~8px 로 작아진다 — 시안 실측).
//   색 = 자산 구분색(토큰) · 빨강/파랑은 등락 전용이라 관계 선에 쓰지 않는다(같이 = 실선 · 반대 = 점선).
import { useEffect, useRef, useState } from 'react'
import { TK, FS, SP } from '@/lib/theme'
import { WEATHER_KO, WEATHER_ROLE, FLAT_M1, FLAT_M3, corrWord, rText, pctText, type RowKey, type SixCorrPair } from '@/lib/sixAssets'

export interface ChartRow { key: RowKey; name: string; color: string; kr: boolean; race: number[] | null; trail: [number | null, number | null][]; m3Name: string; m1Name: string }

function useWidth<E extends HTMLElement>(): [React.RefObject<E | null>, number] {
  const ref = useRef<E>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current; if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)))   // 정수로 — 소수 폭 변화마다 다시 그리지 않게
    ro.observe(el); return () => ro.disconnect()
  }, [])
  return [ref, w]
}

const DASH_KR = '6 5'
const LABEL_GAP = 16

/** 끝 이름표가 겹치지 않게 아래로 민다(위에서부터 차례로). maxY 를 넘으면 아래에서부터 위로 되민다 —
 *  안 그러면 아래쪽에 몰린 이름표가 그림 밖으로 나갔다(375 실측: 레이스 90.4 · 65.9) */
function spread<T extends { y: number }>(items: T[], maxY = Infinity): (T & { ly: number })[] {
  const s = [...items].sort((a, b) => a.y - b.y)
  const out: (T & { ly: number })[] = []
  for (const it of s) { const prev = out[out.length - 1]; out.push({ ...it, ly: prev && it.y - prev.ly < LABEL_GAP ? prev.ly + LABEL_GAP : it.y }) }
  for (let i = out.length - 1; i >= 0; i--) out[i].ly = Math.min(out[i].ly, i === out.length - 1 ? maxY : out[i + 1].ly - LABEL_GAP)
  return out
}

/** ② 1년 레이스 — 1년 전 = 100 */
export function RaceChart({ rows }: { rows: ChartRow[] }) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const series = rows.filter((r): r is ChartRow & { race: number[] } => !!r.race && r.race.length >= 2)
  const H = Math.max(240, Math.min(340, Math.round(w * 0.5)))
  // 좁은 폭(폰)은 끝에 숫자만 — 이름까지 적으면 "종합 원자재 127.4"가 그림 밖으로 넘쳤다(375 실측). 이름은 위 범례가 말한다
  const narrow = w < 480
  const LABEL_W = narrow ? 52 : 132, X0 = 36, X1 = Math.max(X0 + 60, w - LABEL_W), YT = 12, YB = H - 26
  const all = series.flatMap(s => s.race)
  const lo = Math.min(100, ...all), hi = Math.max(100, ...all)
  const step = hi - lo > 60 ? 20 : hi - lo > 25 ? 10 : 5
  const vmin = Math.floor(lo / step) * step, vmax = Math.ceil(hi / step) * step
  const y = (v: number) => YT + (vmax - v) / (vmax - vmin || 1) * (YB - YT)
  const ticks: number[] = []
  for (let v = vmin; v <= vmax + 1e-9; v += step) ticks.push(v)
  const ends = spread(series.map(s => ({ s, y: y(s.race[s.race.length - 1]) })), H - 20)
  return (
    <div ref={ref} style={{ width: '100%', minWidth: 0 }}>
      {w > 0 && series.length > 0 && (
        <svg width={w} height={H} role="img" aria-label={`1년 레이스: ${[...series].sort((a, b) => b.race[b.race.length - 1] - a.race[a.race.length - 1]).map(s => `${s.name} ${s.race[s.race.length - 1].toFixed(1)}`).join(', ')}`} style={{ display: 'block' }}>
          {ticks.map(v => (
            <g key={v}>
              <line x1={X0} x2={X1} y1={y(v)} y2={y(v)} stroke={v === 100 ? TK.line4 : TK.grid} strokeWidth={1} strokeDasharray={v === 100 ? '4 4' : undefined} />
              <text x={X0 - 6} y={y(v) + 4} textAnchor="end" fontSize={FS.micro} fill={TK.sub}>{v}</text>
            </g>
          ))}
          <text x={X0} y={H - 6} fontSize={FS.micro} fill={TK.sub}>1년 전</text>
          <text x={(X0 + X1) / 2} y={H - 6} textAnchor="middle" fontSize={FS.micro} fill={TK.sub}>6달 전</text>
          <text x={X1} y={H - 6} textAnchor="end" fontSize={FS.micro} fill={TK.sub}>지금</text>
          {series.map(s => {
            const n = s.race.length
            const d = s.race.map((v, i) => `${i ? 'L' : 'M'}${(X0 + i * (X1 - X0) / (n - 1)).toFixed(1)} ${y(v).toFixed(1)}`).join(' ')
            return <path key={s.key} d={d} fill="none" stroke={s.color} strokeWidth={2} strokeDasharray={s.kr ? DASH_KR : undefined} strokeLinejoin="round" strokeLinecap="round" />
          })}
          {ends.map(({ s, y: ey, ly }) => (
            <g key={s.key}>
              <circle cx={X1} cy={ey} r={4} fill={s.kr ? TK.card : s.color} stroke={s.color} strokeWidth={2} />
              <line x1={X1 + 4} x2={X1 + 10} y1={ey} y2={ly} stroke={s.color} strokeWidth={1} opacity={0.6} />
              <text x={X1 + 12} y={ly + 4} fontSize={FS.tiny} fontWeight={700} fill={TK.slate200}>{narrow ? '' : `${s.name} `}{s.race[s.race.length - 1].toFixed(1)}</text>
            </g>
          ))}
        </svg>
      )}
    </div>
  )
}

/** ③ 회전 지도 — 가로 3달 · 세로 1달 등락(가운데를 넓게 그린 눈금: 부호 유지 제곱근) */
export function RotationMap({ rows }: { rows: ChartRow[] }) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const pts = rows.filter(r => r.trail.length > 0 && r.trail[r.trail.length - 1][0] != null && r.trail[r.trail.length - 1][1] != null)
  const H = Math.max(300, Math.min(440, Math.round(w * 0.8)))
  // 칸 이름은 판 위 · 아래 바깥에 — 판 안 구석에 두면 극단값 자산(비트코인 −24%)의 점 · 이름표와 겹쳤다(375 실측)
  const L = 40, R = w - 8, T = 26, B = H - 44
  const cx = (L + R) / 2, cy = (T + B) / 2, hw = (R - L) / 2, hh = (B - T) / 2, LIM = 5
  const s = (v: number) => (v < 0 ? -1 : 1) * Math.sqrt(Math.min(Math.abs(v), 25))
  const px = (v: number) => cx + s(v) / LIM * hw, py = (v: number) => cy - s(v) / LIM * hh
  const ticks = [-20, -5, 0, 5, 20]
  const q = (wx: 'sun' | 'clear' | 'fade' | 'rain') => `${WEATHER_KO[wx]} · ${WEATHER_ROLE[wx]}`
  const placed = spread(pts.map(r => { const t = r.trail[r.trail.length - 1] as [number, number]; return { r, x: px(t[0]), y: py(t[1]), t } }), B - 4)
  return (
    <div ref={ref} style={{ width: '100%', minWidth: 0 }}>
      {w > 0 && (
        <svg width={w} height={H} role="img" aria-label={`회전 지도: ${pts.map(r => { const t = r.trail[r.trail.length - 1] as [number, number]; return `${r.name} ${r.m3Name} ${pctText(t[0])} · ${r.m1Name} ${pctText(t[1])}` }).join(', ')}`} style={{ display: 'block' }}>
          <rect x={L} y={T} width={R - L} height={B - T} rx={8} fill={TK.bg3} />
          <rect x={px(-FLAT_M3)} y={py(FLAT_M1)} width={px(FLAT_M3) - px(-FLAT_M3)} height={py(-FLAT_M1) - py(FLAT_M1)} fill={TK.bg7} stroke={TK.line4} strokeDasharray="4 4" />
          <line x1={cx} x2={cx} y1={T} y2={B} stroke={TK.line4} />
          <line x1={L} x2={R} y1={cy} y2={cy} stroke={TK.line4} />
          <text x={R} y={T - 8} textAnchor="end" fontSize={FS.tiny} fontWeight={700} fill={TK.slate300}>{q('sun')}</text>
          <text x={L} y={T - 8} fontSize={FS.tiny} fontWeight={700} fill={TK.slate300}>{q('clear')}</text>
          <text x={R} y={B + 18} textAnchor="end" fontSize={FS.tiny} fontWeight={700} fill={TK.slate300}>{q('fade')}</text>
          <text x={L} y={B + 18} fontSize={FS.tiny} fontWeight={700} fill={TK.slate300}>{q('rain')}</text>
          {ticks.map(v => (
            <g key={v}>
              <text x={px(v)} y={H - 6} textAnchor="middle" fontSize={FS.micro} fill={TK.sub}>{v === 0 ? '0' : pctText(v).replace('.0', '')}</text>
              <text x={L - 4} y={py(v) + 4} textAnchor="end" fontSize={FS.micro} fill={TK.sub}>{v === 0 ? '0' : pctText(v).replace('.0', '')}</text>
            </g>
          ))}
          {pts.map(r => {
            const path = r.trail.filter((t): t is [number, number] => t[0] != null && t[1] != null).map(t => `${px(t[0]).toFixed(1)},${py(t[1]).toFixed(1)}`).join(' ')
            return <polyline key={`t-${r.key}`} points={path} fill="none" stroke={r.color} strokeWidth={2} strokeDasharray={r.kr ? DASH_KR : undefined} strokeLinecap="round" strokeLinejoin="round" opacity={0.5} />
          })}
          {placed.map(({ r, x, y, ly, t }) => {
            const left = x > cx + hw * 0.55
            return (
              <g key={r.key}>
                <circle cx={x} cy={y} r={7} fill={r.kr ? TK.bg3 : r.color} stroke={r.color} strokeWidth={2}>
                  <title>{`${r.name} · ${r.m3Name} ${pctText(t[0])} · ${r.m1Name} ${pctText(t[1])}`}</title>
                </circle>
                <text x={left ? x - 11 : x + 11} y={ly + 5} textAnchor={left ? 'end' : 'start'} fontSize={FS.tiny} fontWeight={700} fill={TK.slate100}>{r.name}</text>
              </g>
            )
          })}
        </svg>
      )}
    </div>
  )
}

const WEB_KEYS: RowKey[] = ['stock', 'crypto', 'commodity', 'bond', 'dxy', 'reit']
const WEB_EDGE_MIN = 0.4

/** ④ 관계도 — 일간 6계열(아파트는 주간이라 제외) 30거래일 상관, |r| ≥ 0.4 만 선 */
export function RelationWeb({ pairs, names, colors, short }: { pairs: SixCorrPair[]; names: Record<RowKey, string>; colors: Record<RowKey, string>; short: Partial<Record<RowKey, string>> }) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const H = Math.max(280, Math.min(400, Math.round(w * 0.85)))
  const cx = w / 2, cy = H / 2, R = Math.min(w, H) / 2 - 40, NR = w < 400 ? 28 : 34
  const pos = Object.fromEntries(WEB_KEYS.map((k, i) => { const t = (-90 + i * 60) * Math.PI / 180; return [k, { x: cx + R * Math.cos(t), y: cy + R * Math.sin(t) }] })) as Record<string, { x: number; y: number }>
  const edges = pairs.filter((p): p is SixCorrPair & { r: number } => p.r != null && Math.abs(p.r) >= WEB_EDGE_MIN && !!pos[p.a] && !!pos[p.b])
  return (
    <div ref={ref} style={{ width: '100%', minWidth: 0 }}>
      {w > 0 && (
        <svg width={w} height={H} role="img" aria-label={`관계도: ${edges.length ? edges.map(e => `${names[e.a]}와 ${names[e.b]} ${rText(e.r)} ${corrWord(e.r)}`).join(', ') : '0.4 이상인 짝 없음'}`} style={{ display: 'block' }}>
          {edges.map(e => {
            const p = pos[e.a], q = pos[e.b], mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2
            return (
              <g key={`${e.a}-${e.b}`}>
                <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={e.r > 0 ? TK.slate200 : TK.slate400} strokeWidth={1 + Math.abs(e.r) * 5} strokeDasharray={e.r > 0 ? undefined : '6 6'} strokeLinecap="round" />
                <rect x={mx - 26} y={my - 12} width={52} height={24} rx={12} fill={TK.bg1} stroke={TK.line1} />
                <text x={mx} y={my + 4} textAnchor="middle" fontSize={FS.tiny} fontWeight={700} fill={TK.slate100}>{rText(e.r)}</text>
              </g>
            )
          })}
          {WEB_KEYS.map(k => (
            <g key={k}>
              <circle cx={pos[k].x} cy={pos[k].y} r={NR} fill={TK.card} stroke={colors[k]} strokeWidth={3} />
              <text x={pos[k].x} y={pos[k].y + 5} textAnchor="middle" fontSize={FS.tiny} fontWeight={800} fill={TK.slate100}>{short[k] ?? names[k]}</text>
            </g>
          ))}
        </svg>
      )}
      {w > 0 && edges.length === 0 && <p style={{ margin: `${SP.sm}px 0 0`, fontSize: FS.tiny, color: TK.sub }}>요즘은 0.4 이상으로 뚜렷하게 엮인 짝이 없어요.</p>}
    </div>
  )
}
