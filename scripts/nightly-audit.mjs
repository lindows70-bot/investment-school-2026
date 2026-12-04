#!/usr/bin/env node
// 🌙 야간 읽기 전용 감사 — 자는 동안 돌려 아침에 보고서만 남긴다.
//
// ⛔ 코드를 고치지 않는다(구조적으로 불가):
//    · Gemini 감사 = `--approval-mode plan`(읽기 전용)
//    · Codex 리뷰  = review 전용 커맨드(수정 금지가 커맨드 정의에 명시)
//    고치는 것은 사람이 아침에 보고서를 읽고 판단해서 한다.
//    ⚠️ '밤새 코드를 고치는' 자동화는 의도적으로 만들지 않았다 — 검토 없이 쌓인 변경은
//       아침에 재검증하는 비용이 더 크다(2026-07-28 판단).
//
// 왜 야간인가: 2026-07-28 Gemini 첫 감사가 **2주 죽어 있던 기능**(marks-cycle v3/v4 불일치로
//   FCF 방어 틸트 미발동)을 잡았다. 매일 돌았다면 2주가 아니라 하루 만에 잡혔다.
//
// 한도 배려: 오늘 커밋이 없으면 리뷰를 건너뛰고, 캐시 키 후보가 0이면 API 호출조차 하지 않는다.
//
// 사용: node scripts/nightly-audit.mjs   (작업 스케줄러가 매일 1회 호출)
import { spawnSync } from 'child_process'
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'fs'

const sh = (cmd, args, opts = {}) =>
  spawnSync(cmd, args, { encoding: 'utf8', shell: process.platform === 'win32', ...opts })

const kst = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
const out = [`# 🌙 야간 감사 — ${kst}`, '']
const t0 = Date.now()

/** 각 단계의 성공 여부 — 하나라도 실패면 보고서 최상단에 띄우고 last-head 를 전진시키지 않는다 */
const status = { codex: 'skip', gemini: 'skip', invariants: 'skip' }

/** 🔒 상시 불변식 — "한 번 고쳤는데 나중에 조용히 어긋나는" 유형만 넣는다(2026-08-28 신설).
 *  그날 하루에 두 번 당했다: ①킬스위치 임계값이 판정식과 갈릴 수 있음
 *  ②국면 라벨이 금리 방향을 부정("금리 고점·동결"인데 "기준금리 인상")했는데 빌드·타입체크가 못 잡았다.
 *  ⛔ 일회성 마이그레이션 확인(verify-season-regression)은 넣지 않는다 — 상시 참인 명제가 아니다. */
const INVARIANTS = [
  { file: 'scripts/verify-regime-label.mjs', label: '국면 라벨 × 금리방향 모순' },
  { file: 'scripts/verify-kill-switch.mjs', label: '킬스위치 임계값 = 판정식' },
  // 2026-09-05 신설 — CPI 가 화면마다 달랐다(3.5% vs 3.3%). 인덱스 산술로 12개월을 세다가
  //   결측(2025-10)에 밀려 13개월 차분이 됐는데 빌드·타입체크·화면검증이 전부 통과했다.
  { file: 'scripts/verify-cpi-consistency.mjs', label: 'CPI 화면 간 값·기준월 일치' },
  // 2026-09-22 신설 — 같은 함정의 두 번째 얼굴. ETF 순유입이 스냅샷 **개수**로 기간을 세고 있어
  //   하루만 빠져도 '1주'가 2~3주가 된다(값은 그럴듯해 화면검증으로 안 잡힌다).
  { file: 'scripts/verify-etf-flow-window.mjs', label: 'ETF 순유입 기간 = 실제 달력 구간' },
  // 2026-09-22 신설 — 거래가 멈춘 종목(GREE)의 마지막 완성 봉이 두 달 전이라 그 날짜로 적립됐다.
  //   성적 적립의 1원칙(⛔ 소급 금지)이 조용히 깨지는 유일한 경로라 기계로 감시한다.
  { file: 'scripts/verify-usm-no-backdate.mjs', label: '미국 스마트머니 소급 적립 없음' },
  // 2026-09-26 신설 — app_cache 에 지우는 장치가 없어 DB 무료 한도를 넘겼다. 정리 허용 목록이 키 버전업을
  //   따라가지 못하면 조용히 아무것도 안 지우거나(누적 재발), 옛 버전 접두어를 코드가 다시 읽게 된다.
  { file: 'scripts/verify-cache-purge.mjs', label: 'app_cache 정리 허용 목록 = 코드의 현재 키' },
  // 2026-09-27 신설 — 환율 라우트의 고정 상수(stale-constant)가 HTTP 200 이라 '실제 환율(live)'로 판정돼
  //   폴백으로 잰 결과가 캐시에 박제될 수 있었다. 판정이 다시 느슨해지면 값은 그럴듯해 화면검증으로 안 잡힌다.
  { file: 'scripts/verify-fx-live.mjs', label: '환율 live 판정(고정 상수 ≠ 실제 환율)' },
  // 2026-09-27 신설 — 시장 탭 원천 11종(네이버 polling·m.stock·front-api·stock.naver.com·업비트·CNN·alternative.me·야후)은
  //   크론 산출물이 아니라 cron-health 가 못 본다(감시 목록에 없는 것은 죽어도 모른다). 형식·금액 단위(원)·신선도를 매일 본다.
  { file: 'scripts/verify-market-board-sources.mjs', label: '시장 탭 원천 생존·단위·신선도' },
  // 2026-09-27 — 수급 표 등락률이 이전 행 종가로 나눠 네이버와 달랐다(삼성전자 +3.24% vs +3.62%) · 라이브 대조 포함
  { file: 'scripts/verify-kr-day-change.mjs', label: '국내 당일 등락률 = 네이버' },
  // 2026-09-27 — 간편 화면(/s)에서 분석 화면으로 새는 링크가 30개까지 쌓였다(단계마다 '일단 링크로'). 문은 전환 버튼 2곳뿐이어야 한다
  { file: 'scripts/verify-simple-mode-exits.mjs', label: '간편 화면 출구 = 전환 버튼 2곳(+단계별 임시 허용)' },
  { file: 'scripts/verify-scale.mjs', label: '투자학교 저울 — 숫자 칸 전부 출처·날짜 이름표 · 원천 빈 칸 0(라이브)' },
  // 2026-09-27 신설 — 네이버가 옛 PC 페이지를 폐기(410·리다이렉트)했는데 라우트가 200 + 빈 응답이라 아무 감시에도 안 걸렸다.
  //   원천 형식·코드표·단위(독립 원천 대조)·신선도와 **프로덕션 응답**까지 본다 — 로컬에서 살아 있어도 Vercel 이 못 닿으면 화면은 빈다.
  { file: 'scripts/verify-naver-market-sources.mjs', label: '네이버 신규 원천(투자자 매매동향·증시자금동향·업종 목록) 형식·단위·프로덕션 응답' },
  // 2026-09-30 신설 — 네이버 basic 의 업종 필드가 사라져 국내 전 종목 업종이 '모름'이었다(빌드·타입체크 통과). 업종 목록 79개 → 섹터 전수 · 프로덕션 응답
  { file: 'scripts/verify-naver-upjong.mjs', label: '국내 업종 SSOT — 업종명→섹터 전수(기타 제외 0 미분류) · 프로덕션 /api/stock-info 업종' },
  // 2026-09-30 신설 — 규제 레이더 항목마다 근거 기사 링크(srcIdx 서버 검증). 가드가 무력해지면 링크 없는 요약으로 조용히 돌아간다
  { file: 'scripts/verify-crypto-regulation.mjs', label: '규제 레이더 — 항목마다 근거 기사 1개 이상 · 링크 http(s) · 프로덕션' },
  // 2026-09-30 등록 — 명언 상수 = quotes.md 글자 그대로 · 원문 미확인 귀속은 작자 미상 · 투자·삶 명언이 섞여 순환
  { file: 'scripts/verify-quotes.mjs', label: '오늘의 명언 — 상수 = quotes.md 원문 · 미확인 귀속 0 · 순환 섞임' },
  // 2026-10-01 등록 — '오늘 알려드려요' 8규칙 순환·빈 규칙 건너뛰기·문구 분기(명령 문구 0)
  { file: 'scripts/verify-learn-tips.mjs', label: '오늘 알려드려요 — 8규칙 순환 · 빈 규칙 건너뜀 · 문구 분기' },
  // 2026-10-01 신설 — 네이버 basic 에서 per·eps·배당·시총·52주가 사라져 주가 라우트·린치 분류의 국내 지표가 통째로 null 이었다(null 은 조용해서 아무 검사에도 안 걸렸다)
  { file: 'scripts/verify-naver-basics.mjs', label: '국내 기본 지표 — 네이버 integration 형식 · 주가 라우트 지표가 비지 않고 종목 정보와 같은 값' },
  // 2026-10-01 신설 — 같은 종목의 린치 분류가 분류 라우트와 스크리너 두 곳에 따로 적혀 94종 중 25종이 달랐다(값이 그럴듯해 화면검증으로는 안 잡힌다)
  { file: 'scripts/verify-lynch-known.mjs', label: '린치 고정 분류표 — 스크리너 유니버스 표와 어긋남 0 · 분류 라우트가 같은 표' },
  // 2026-10-01 신설 — 같은 종목의 린치 적정가가 화면마다 달랐다(EPS·배수표가 화면마다 따로). 세 화면이 한 함수만 부르는지 본다
  { file: 'scripts/verify-lynch-fair.mjs', label: '린치 적정가 SSOT — 계산 규칙 · 세 화면이 lynchFairValue 만 호출' },
  // 2026-10-02 신설 — DART 수집이 올해(보고서 없는 해)를 기준으로 부르고 CIS 만 내는 회사를 버려, 과거 연도 EPS 가 0 으로 나갔다(0 은 조용하다)
  { file: 'scripts/verify-financials-years.mjs', label: '재무 API 확정 연도 — 국내 5개 연도 EPS·매출이 비어 있지 않고 DART 값과 같음' },
  // 2026-10-18 신설 — 인라인 <style> 텍스트의 따옴표 하나로 홈이 열릴 때마다 하이드레이션이 깨졌다(화면은 조용히 복구돼 안 보였다)
  { file: 'scripts/verify-style-text.mjs', label: '인라인 <style> 텍스트에 " \' & < > 없음(하이드레이션)' },
  // 2026-10-18 신설 — 버전 올린 뒤 남은 옛 접두어 행(7,200행·60%)을 아무도 안 세고 있었다
  { file: 'scripts/verify-cache-orphans.mjs', label: 'app_cache 고아 행(옛 버전 접두어) 상한' },
  { file: 'scripts/verify-fomc-schedule.mjs', label: 'FOMC 일정표 — 앞으로 남은 회의 2개 이상 · 복제본 일치' },
  { file: 'scripts/verify-api-gates.mjs', label: 'API 게이트 — 유료·쿼터 키를 입력으로 부르는 라우트 전부 인증' },
  { file: 'scripts/verify-cron-monitors.mjs', label: '크론 ↔ 상태판 1:1(경로·요일·시각)' },
  { file: 'scripts/verify-shared-libs.mjs', label: '공용 lib(구글뉴스 파서·업비트·역할 분류·청크 오류 판별·FRED URL) 단위 불변식' },
  { file: 'scripts/verify-ipo-cycle.mjs', label: 'IPO 하이프 사이클 — 상장일 = 원천 첫 거래일 · 화면값 = 원천 재계산 · 상장 대기 목록 새 상장 감지' },
  { file: 'scripts/verify-universe-tickers.mjs', label: '종목 목록 생존 — 손으로 적은 950여 종목에 상장폐지·티커 변경이 없는가' },
  { file: 'scripts/verify-cron-health.mjs', label: '크론 상태판 — Vercel 크론 모니터 stale 0(상태판이 잡은 것을 보고서로)' },
  { file: 'scripts/verify-crisis-signal.mjs', label: '위기 신호등 — 등 색 = 선생님 화면 판정 · 금리차·설비투자 = 원천 재계산 · 출처·날짜 · 못 가져온 등 0' },
  { file: 'scripts/verify-guru-funds.mjs', label: '거장 13F — 추적 법인 전부 로드 · 새로 묵은 신고 감지(법인 교체) · 금액 단위 · 풋/콜 분리 · 합의 종목 제외 규칙' },
  { file: 'scripts/verify-six-assets.mjs', label: '6대 자산 — 기간 등락 원천 재계산 · 날씨 = 회전 지도 칸 · 레이스 끝 = 1년 · 아파트 = 주간 지수 화면 값 · 상관 재계산 · 권유 어휘 없음' },
  { file: 'scripts/verify-toss-trading.mjs', label: '토스 주문 창구 — 다섯 문(스위치·장소·출처·사람·금액) · 주문표 재전송 = 같은 번호 · 기록 먼저 · 토큰 단일 비행 · 라우트 전부 문 통과(가짜 fetch · 실제 토스 호출 0)' },
]

/**
 * 도구가 "돌긴 했는데 아무것도 못 했다"를 성공으로 세지 않기 위한 판정.
 * ⚠️ 2026-08-02 감사는 Codex 가 "Reviewer failed to output a response" 를 뱉었는데도
 *    보고서가 정상 완료로 끝났고, last-head 까지 전진해 **커밋 50건이 영구 미리뷰**로 남았다.
 */
const looksFailed = (r, body) =>
  r?.error != null || r?.status !== 0 ||
  /failed to output a response|rate.?limit|quota|usage limit|not authenticated|command not found/i.test(body)

/** ⏳ Codex 무료 한도 쿨다운 (2026-09-05 신설)
 *  실측: 한도가 소진되면 응답이 **복구 시각을 알려준다**
 *    `Codex error: You've hit your usage limit. ... try again at Sep 10th, 2026 10:51 PM.`
 *  그런데 그 값을 아무도 안 썼다('있는데 안 쓴 데이터' — 이 프로젝트 최다 결함 유형).
 *  결과로 두 가지가 났다:
 *    ① 한도가 없는 걸 알면서 **매일 리뷰를 걸고 타임아웃까지 기다렸다**(로그 실측 585·426·242초).
 *       9/5 실행은 그러다 강제 종료(0xC000013A)돼 보고서가 아예 안 써졌다.
 *    ② 보고서 배너에 `2026-08-27까지` 라는 **하드코딩 날짜**가 박혀 있어, 읽는 사람이 언제 풀리는지 몰랐다.
 *  → 복구 시각을 파일에 적어 두고 그 전에는 **시도조차 하지 않는다**. 배너 날짜도 이 값에서 나온다.
 *  ⚠️ 쿨다운이어도 last-head 는 전진시키지 않는다 — 미리뷰 구간은 그대로 남아야 한다. */
const COOLDOWN = '.audit/codex-cooldown.json'
function readCooldown() {
  try {
    const j = JSON.parse(readFileSync(COOLDOWN, 'utf8'))
    return Number.isFinite(j?.at) ? j : null
  } catch { return null }
}
/** 응답에서 복구 시각을 뽑는다 — 못 뽑으면 null(그때는 쿨다운을 새로 쓰지 않는다). */
function parseResumeAt(body) {
  const m = /try again at ([A-Z][a-z]{2}\.? \d{1,2}(?:st|nd|rd|th)?,? \d{4},? \d{1,2}:\d{2}\s?[AP]M)/i.exec(body || '')
  if (!m) return null
  const raw = m[1]
  // "Sep 10th, 2026 10:51 PM" → 서수 접미사를 떼야 Date.parse 가 읽는다. 타임존 표기가 없으므로 로컬(KST)로 해석된다.
  const at = Date.parse(raw.replace(/(\d+)(st|nd|rd|th)/i, '$1'))
  return Number.isFinite(at) ? { at, raw } : null
}

/** 마지막 감사 이후 며칠 비었는지 — 감사가 조용히 멈춘 걸 아침에 알아채는 유일한 단서 */
function gapDays() {
  try {
    if (!existsSync('.audit')) return 0
    const prev = readdirSync('.audit').filter(f => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort()
    const last = prev.filter(f => f.slice(0, 10) < kst).pop()
    if (!last) return 0
    return Math.round((Date.parse(kst) - Date.parse(last.slice(0, 10))) / 86400_000)
  } catch { return 0 }
}

// ── ① 오늘 커밋에 대한 Codex 리뷰 ──────────────────────────────────────────
out.push('## 🔍 Codex 코드 리뷰')
let head = null
try {
  // ⚠️ 기준을 '오늘 00:00 이후'로 잡으면 안 된다 — 감사는 새벽에 도는데 작업은 전날 했으므로
  //    매번 0건이 된다(첫 실행에서 실제로 그랬다). **지난 감사 이후 전부**를 본다.
  //    PC가 며칠 꺼져 있어도 놓치지 않는다.
  head = sh('git', ['rev-parse', 'HEAD']).stdout.trim()
  const stamp = '.audit/last-head'
  let base = existsSync(stamp) ? readFileSync(stamp, 'utf8').trim() : ''
  // 첫 실행(또는 기록된 커밋이 rebase·gc 로 사라진 경우) → 최근 24시간으로 폴백
  // ⚠️ `cat-file -e SHA^{commit}` 을 쓰지 마라 — Windows cmd 에서 **`^` 가 이스케이프 문자**라
  //    shell:true 로 넘기면 SHA 가 잘려 항상 실패한다(실측: status 128, "Not a valid object name").
  //    캐럿 없는 `cat-file -t` 로 타입만 확인한다.
  const alive = !!base && sh('git', ['cat-file', '-t', base]).stdout.trim() === 'commit'
  if (!alive) base = sh('git', ['rev-list', '-1', '--before="24 hours ago"', 'HEAD']).stdout.trim()

  const n = base ? Number(sh('git', ['rev-list', '--count', `${base}..HEAD`]).stdout.trim() || 0) : 0

  const cool = readCooldown()

  // 🧢 한 번에 보내는 구간 상한(2026-09-13 실사고) — 밀린 465건·473건을 통째로 보내 **월 한도**를 한 방에 태웠다
  //    (9/5 → 9/10 복구, 9/13 → 10/11 복구). 최신 REVIEW_CAP 건만 보내고, 그 앞은 미리뷰로 **정직하게 남긴다**.
  //    last-head 는 성공 시 HEAD 로 전진하므로 앞 구간은 다시 안 본다 — '리뷰 안 된 구간이 있다'는 사실만 보고서에 남는다.
  const REVIEW_CAP = 12
  const capped = n > REVIEW_CAP
  const reviewBase = base && capped ? (sh('git', ['rev-parse', `HEAD~${REVIEW_CAP}`]).stdout.trim() || base) : base
  const rangeNote = base ? `커밋 ${n}건 (\`${base.slice(0, 7)}..HEAD\`)${capped ? ` — 한도 배려로 **최신 ${REVIEW_CAP}건만**(\`${reviewBase.slice(0, 7)}..HEAD\`) · 앞 ${n - REVIEW_CAP}건은 미리뷰로 남김` : ''}` : ''

  /** 🔁 Gemini 폴백 — Codex 가 쿨다운·실패면 같은 구간을 gemini-review.mjs 로 본다(2026-09-13 신설).
   *  Codex 대체가 아니라 공백 메우기다. 성공하면 status.codex 를 'gemini' 로 두어 배너에 폴백이었음을 남기고 last-head 를 전진시킨다
   *  (전진 안 하면 밀린 구간이 매일 다시 쌓여 상한에 계속 걸린다). 실패하면 Codex 상태를 그대로 둔다. */
  const geminiFallback = (reason) => {
    out.push(`- 🔁 **Gemini 폴백 리뷰**(${reason}) — 같은 구간을 gemini-2.5-flash 로 봅니다. Codex 보다 얕다는 것을 알고 읽을 것.`, '')
    const g = sh('node', ['scripts/gemini-review.mjs', '--base', reviewBase], { timeout: 8 * 60_000 })
    const gb = `${g.stdout || ''}${g.stderr || ''}`.split('\n').filter(l => !/DeprecationWarning|trace-deprecation|^\s+at /.test(l)).join('\n').trim()
    const ok = g.status === 0 && !g.error && /리뷰 완료/.test(gb)
    if (ok) status.codex = 'gemini'
    else out.push('- ❌ **Gemini 폴백도 실패 — 이 구간은 검토되지 않았습니다.**', '')
    out.push(gb || '(출력 없음)')
    return ok
  }

  if (!base) out.push('- 기준 커밋을 찾지 못했습니다(저장소 이력 부족). 건너뜀.')
  // ⚠️ '볼 게 없어서 안 봤다'를 '봤는데 깨끗하다'로 적으면 안 된다 — 배너가 ✅(Codex) 로 나와
  //    읽는 사람은 리뷰가 통과했다고 읽는다(2026-09-22 실제 보고서에서 확인). skip 은 skip 으로.
  else if (n === 0) { out.push('- 지난 감사 이후 새 커밋 없음 → 리뷰할 것이 없습니다(한도 절약).'); status.codex = 'nocommit' }
  else if (cool && cool.at > Date.now()) {
    // 한도가 아직 안 풀렸다 — 부르지 않는다(불러 봐야 같은 에러를 받고 시간만 태운다).
    status.codex = 'cooldown'
    out.push(`- ⏳ **Codex 무료 한도 소진 — \`${cool.raw}\` 이후 재시도합니다.**`,
      '  (한도 응답이 알려준 시각입니다. 그 전에는 호출하지 않습니다 — 매번 타임아웃까지 기다리던 것을 없앴습니다)',
      `- ${rangeNote}`, '')
    geminiFallback('Codex 쿨다운')
  }
  else {
    out.push(`- ${rangeNote} 리뷰`, '')
    // 모델 이름은 낡는다 — 2026-11-23 실측: 설정의 gpt-5.5 가 계정 목록에서 사라져 10/17부터 매일 400 model_not_found 였다.
    //   ① 지난번에 된 모델(.audit/codex-model.json)이 있으면 그걸로 ② 없으면 Codex 기본값 ③ 'model_not_found' 면 계정의 모델 목록
    //   (codex debug models)을 차례로 시험해 되는 모델을 찾아 적어 둔다. 목록에 있다고 다 되는 게 아니다(gpt-6-luna 는 목록에 있지만 거부됐다)
    const MODEL_FILE = '.audit/codex-model.json'
    const savedModel = (() => { try { return JSON.parse(readFileSync(MODEL_FILE, 'utf8')).model || null } catch { return null } })()
    const runReview = model => sh('node', [
      '"C:/Users/lindo/.claude/plugins/cache/openai-codex/codex/1.0.6/scripts/codex-companion.mjs"',
      'review', '--wait', '--scope', 'branch', '--base', reviewBase, ...(model ? ['--model', model] : []),
    ], { timeout: 15 * 60_000 })
    const modelErr = x => /not supported when using Codex with a ChatGPT account|model_not_found/i.test(`${x.stdout || ''}${x.stderr || ''}`)
    let r = runReview(savedModel)
    if (modelErr(r)) {
      let slugs = []
      try { const cat = JSON.parse(sh('codex', ['debug', 'models'], { timeout: 60_000 }).stdout || '{}'); slugs = (cat.models ?? []).filter(m => m.visibility === 'list').map(m => m.slug).filter(Boolean) } catch { /* 목록을 못 읽으면 아래에서 실패로 보고 */ }
      for (const m of slugs.filter(s => s !== savedModel)) {
        const t = runReview(m)
        if (!modelErr(t)) { r = t; writeFileSync(MODEL_FILE, JSON.stringify({ model: m, foundAt: new Date().toISOString(), tried: slugs }, null, 2), 'utf8'); out.push(`- 🔁 Codex 기본 모델이 거부돼 계정 목록에서 되는 모델을 찾았습니다 → \`${m}\`(\`${MODEL_FILE}\` 에 기록 · 다음부터 이 모델로).`); break }
      }
    }
    const body = `${r.stdout || ''}${r.stderr || ''}`
      .split('\n').filter(l => !/^\[codex\]|DeprecationWarning|trace-deprecation|^\s+at /.test(l))
      .join('\n').trim()
    if (looksFailed(r, body)) {
      status.codex = 'fail'
      // 한도 응답이면 복구 시각을 적어 둔다 → 그때까지 다시 부르지 않는다
      const resume = parseResumeAt(`${r.stdout || ''}${r.stderr || ''}`)
      if (resume) {
        writeFileSync(COOLDOWN, JSON.stringify({ ...resume, seenAt: new Date().toISOString() }, null, 2), 'utf8')
        out.push(`- ⏳ 한도 소진 — \`${resume.raw}\` 이후 재시도하도록 기록했습니다(\`${COOLDOWN}\`).`)
      }
      // 원인을 '리뷰어가 응답을 못 했다'로 뭉뚱그리지 않는다 — 2026-11-23 재현: 10/17부터의 실패는 크기·한도가 아니라
      //   "The 'gpt-5.5' model is not supported when using Codex with a ChatGPT account"(400 model_not_found)였다.
      //   gpt-5.4·5.3-codex·5-codex·5 도 같은 오류 → 모델이 아니라 계정(구독·로그인 방식) 문제라 사람이 `codex login` 을 확인해야 한다
      if (/not supported when using Codex with a ChatGPT account|model_not_found/i.test(`${r.stdout || ''}${r.stderr || ''}`))
        out.push('- 🔑 **원인: Codex 계정이 모델을 못 씀**(400 model_not_found — "ChatGPT 계정으로는 지원되지 않는 모델"). 다른 모델로 바꿔도 같았다(2026-11-23 재현) → 터미널에서 `codex login` 과 ChatGPT 구독의 Codex 사용 가능 여부를 확인할 것.')
      out.push(`- ❌ **Codex 리뷰 실패.**`, '', body || '(출력 없음)', '')
      geminiFallback('Codex 실패')
    } else { status.codex = 'ok'; out.push(body || '(출력 없음)') }
  }
} catch (e) { status.codex = 'fail'; out.push(`- ⚠️ 실패: ${e.message}`) }

// ── ② 캐시 키 정합성 감사 ─────────────────────────────────────────────────
out.push('', '## 🔑 캐시 키 정합성 (writer/reader 버전 불일치)')
try {
  const r = sh('node', ['scripts/gemini-audit.mjs', 'cache-keys'], { timeout: 10 * 60_000 })
  const body = `${r.stdout || ''}${r.stderr || ''}`
    // eslint-disable-next-line no-control-regex
    .replace(/\u001b\[[0-9;]*m/g, '')
    .split('\n').filter(l => !/DeprecationWarning|trace-deprecation|True color|Ripgrep|^\s+at /.test(l))
    .join('\n').trim()
  if (looksFailed(r, body)) { status.gemini = 'fail'; out.push('- ❌ **정합성 감사 실패 — 이번 회차는 점검되지 않았습니다.**', '') }
  else status.gemini = 'ok'
  out.push(body || '(출력 없음)')
} catch (e) { status.gemini = 'fail'; out.push(`- ⚠️ 실패: ${e.message}`) }

// ── ③ 상시 불변식 검증 ────────────────────────────────────────────────────
out.push('', '## 🔒 불변식 (판정식 ↔ 화면이 어긋났는지)')
try {
  const fails = []
  for (const inv of INVARIANTS) {
    const r = sh('node', [inv.file], {
      timeout: 8 * 60_000,
      // lib 단위검증 레시피 — 별칭(@/) 해석에 프로젝트 node_modules 가 필요하다
      env: { ...process.env, NODE_PATH: `${process.cwd()}/node_modules` },
    })
    const body = `${r.stdout || ''}${r.stderr || ''}`
      .split('\n').filter(l => !/DeprecationWarning|trace-deprecation|^\s+at /.test(l)).join('\n').trim()
    // ⚠️ '돌긴 했는데 아무것도 못 했다'를 통과로 세지 않는다 — 통과 문구가 **실제로 찍혔는지**까지 본다
    const passed = r.status === 0 && !r.error && /전부 통과/.test(body)
    out.push(`- ${passed ? '✅' : '❌'} **${inv.label}** (\`${inv.file}\`)`)
    if (!passed) {
      fails.push(inv.label)
      out.push('', '```', body.split('\n').filter(l => /❌|원천|실패/.test(l)).slice(0, 12).join('\n') || '(출력 없음)', '```', '')
    }
  }
  status.invariants = fails.length ? 'fail' : 'ok'
  if (fails.length) out.push('', `> ⚠️ **${fails.join(' · ')}** 가 깨졌습니다 — 화면이 서로 다른 말을 하고 있을 수 있습니다(제2원칙).`, '')
} catch (e) { status.invariants = 'fail'; out.push(`- ⚠️ 실패: ${e.message}`) }

// ── 보고서 저장 ───────────────────────────────────────────────────────────
out.push('', '---',
  `_${Math.round((Date.now() - t0) / 1000)}초 · 읽기 전용(코드 변경 없음) · 지적은 재현으로 확인 후 채택할 것_`)

// 최상단 상태 배너 — 보고서가 '있다'는 것과 '제대로 돌았다'는 건 다른 말이다.
const icon = { ok: '✅', fail: '❌', skip: '⏭️', nocommit: '⏭️', cooldown: '⏳', gemini: '🔁' }
const codexTag = { gemini: '(Gemini 폴백)', ok: '(Codex)', nocommit: '(새 커밋 없음)' }[status.codex] ?? ''
const gap = gapDays()
const banner = [
  `**상태** — 코드 리뷰 ${icon[status.codex]}${codexTag} · 캐시 정합성 ${icon[status.gemini]} · 불변식 ${icon[status.invariants]}`,
]
if (gap > 1) banner.push(`> ⚠️ **직전 감사가 ${gap}일 전입니다** — 그 사이 감사가 돌지 않았습니다(PC 절전·배터리 등).`)
// ⚠️ 날짜를 하드코딩하지 마라 — '2026-08-27까지'가 박혀 있어 한도가 풀린 뒤에도 그렇게 읽혔다.
//    복구 시각은 한도 응답이 알려주므로 그 값에서 뽑는다(제1원칙: 화면 숫자는 데이터에서).
{
  const c = readCooldown()
  if (status.codex === 'gemini' && c && c.at > Date.now())
    banner.push(`> 🔁 **Codex 쿨다운(\`${c.raw}\` 까지) — 이 회차는 Gemini 폴백으로 리뷰했습니다.** Codex 보다 얕으니 P1 만 믿고 나머지는 참고로.`)
  else if (status.codex === 'gemini')
    banner.push('> 🔁 Codex 가 실패해 **Gemini 폴백**으로 리뷰했습니다. Codex 보다 얕으니 P1 만 믿고 나머지는 참고로.')
  else if (status.codex === 'cooldown' && c)
    banner.push(`> ⏳ **Codex 무료 한도 소진** — \`${c.raw}\` 이후 자동 재시도합니다. Gemini 폴백도 실패해 이 구간은 미리뷰입니다.`)
  else if (status.codex === 'fail')
    banner.push('> ⚠️ Codex 리뷰가 실패했습니다. 리뷰 기준점은 전진하지 않으므로 복구되면 자동으로 밀린 구간을 봅니다.')
}
out.splice(1, 0, ...banner, '')

mkdirSync('.audit', { recursive: true })
const path = `.audit/${kst}.md`
writeFileSync(path, out.join('\n'), 'utf8')
writeFileSync('.audit/latest.md', out.join('\n'), 'utf8')
// ⚠️ 기준점은 **리뷰가 실제로 성공했을 때만** 전진시킨다.
//    실패해도 갱신하면 그 구간은 영영 리뷰되지 않는다(2026-08-02 에 커밋 50건이 그렇게 유실됐다).
//    Gemini 폴백 성공도 '리뷰됨'으로 쳐서 전진한다 — 안 그러면 쿨다운 한 달 내내 같은 구간이 매일 다시 쌓여 상한에 걸린다.
if (head && (status.codex === 'ok' || status.codex === 'gemini')) writeFileSync('.audit/last-head', head, 'utf8')
const summary = `codex=${status.codex} gemini=${status.gemini} invariants=${status.invariants}${gap > 1 ? ` gap=${gap}일` : ''}`
console.log(`[nightly-audit] ${path} 작성 완료 (${Math.round((Date.now() - t0) / 1000)}초) · ${summary}`)
// 실패가 있으면 비정상 종료 — 작업 스케줄러 'LastTaskResult' 에 남아 조용한 실패를 막는다
// ⏳ 'cooldown' 은 여기 넣지 않는다 — 알려진 날짜가 있고 스스로 풀리며 보고서가 그 사실을 말한다.
//    닷새 내내 비정상 종료를 남기면 진짜 실패가 묻힌다(경보 피로).
if (status.codex === 'fail' || status.gemini === 'fail' || status.invariants === 'fail') process.exitCode = 1
