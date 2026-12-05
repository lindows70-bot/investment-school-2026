# 토스 주문 창구 — 체크리스트

모의투자가 없다. 안전장치가 먼저고 주문은 그 뒤다.

## 0. 실측 · 설계
- [x] 토스 공식 명세 1.2.32 · 개요 · FAQ 실측(context-notes 판정표)
- [x] 이 PC 에서 토큰 · 시세 통과 확인(계좌/주문 주소 미호출)
- [x] 결정 — PC 먼저 · 일반 주문만 · 1회 100만/하루 500만 · 설계 승인(2026-12-04)
- [x] 구현 계획(`implementation-plan.md`)

## 1. 안전장치 · 통신 (화면보다 먼저)
- [x] `lib/toss/guard.ts` + 단위 검사
- [x] `lib/toss/client.ts`(토큰 단일 비행 · 재발급 1회 · `fetch` 주입) + 검사
- [x] `lib/toss/orderLog.ts` · `tickets.ts` · `orderFlow.ts` · `gate.ts` + 검사(불변식 92개 · 2026-12-04)
- [x] `.toss/` 를 `.gitignore` · `.vercelignore` 에
- [x] `tossQuote.ts` 토큰을 `client.ts` 로 일원화

## 2. 라우트 · 화면
- [x] `/api/toss/status` · `quote` · `account` · `orders`(GET) — 조회 문
- [x] `/api/toss/orders/preview` · `orders`(POST) · `[id]/cancel` · `[id]/modify` — 주문 문
- [x] 로컬 서버 실측 — 로그인 없음 · 출처 없음 · 외부 출처 · Host 위조 11가지 전부 403(상태 조회만 200 · `.toss` 기록 0줄)
- [x] `/trade` 화면(종목 · 호가 · 주문표 · 확인 길게 누르기 · 내 주문) · 토큰(TK/FS/RAD/SP) — 소유자 미설정 안내까지 로컬 확인

## 3. 검증 · 기록
- [x] `verify-toss-trading.mjs`(92개) + 야간 감사 등록("전부 통과" 문구)
- [x] `check` · `check:build`
- [x] 화면 세 폭 확인(2026-12-05 · 소유자 로그인 · 스위치 켜진 상태에서 보기 · 종목 조회만) — 1280 · 768 · 375 가로 넘침 · 잘림 · 세로 찍힘 0 · 콘솔 오류 0. 고친 것: 조회 버튼 글자 두 줄 쪼개짐. 주문 · 확인 · 정정 · 취소 버튼은 누르지 않음
- [x] CLAUDE.md 원칙 문구 · 환경변수 목록 · `docs/history/2026-12.md` · `docs/README.md`
- [ ] 👤 사용자: `TOSS_OWNER_EMAIL` · 스위치 `true` · 토스 앱 거래소 '통합' → 첫 실주문(체결 안 될 지정가 1주 → 미체결 확인 → 취소)
