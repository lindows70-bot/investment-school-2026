# 토스 주문 창구 — 결정 · 근거 · 실측

## Phase 0 판정표 (2026-12-04 실측)

### 원천 문서 (토스 공식 · 공개)
| 무엇 | 주소 | 판정 |
|---|---|---|
| 안내(LLM용) | https://developers.tossinvest.com/llms.txt | ✅ 200 |
| REST 명세(OpenAPI 3.1 · **버전 1.2.32**) | https://openapi.tossinvest.com/openapi-docs/latest/openapi.json | ✅ 538 KB — 이것이 기준 |
| 개요(속도 제한 · 오류 · 웹소켓) | https://openapi.tossinvest.com/openapi-docs/overview.md | ✅ |
| 자주 묻는 질문 | https://openapi.tossinvest.com/openapi-docs/faq.md | ✅ |
| 실시간 명세(AsyncAPI) | https://openapi.tossinvest.com/openapi-docs/latest/asyncapi.json | 미확인(구현 전 읽기) |
| 호스트 루트 · /docs · /swagger 등 | openapi.tossinvest.com | ❌ 403 `edge-blocked`(문서는 위 경로로만) |

### 명세에서 확인한 것
- **범위**: 국내(KRX + NXT 통합) · 미국 주식. 시세 · 호가 · 체결 · 캔들 · 종목 · 환율 · 장 운영 · 계좌 · 보유 · 거래내역 · 주문 · 조건주문.
- **주문 생성** `POST /api/v1/orders` — 필수 `symbol` · `side`(BUY/SELL) · `orderType`(LIMIT/MARKET) · `quantity` 또는 `orderAmount`(둘 중 하나). `price` 는 지정가에만. `timeInForce` DAY(기본) · CLS · OPG. 계좌 헤더 `X-Tossinvest-Account`(= `GET /api/v1/accounts` 의 `accountSeq`) 필수.
  - `clientOrderId` = **멱등성 키**(최대 36자 · 10분 유효). 안 보내면 재전송마다 새 주문. 같은 키 · 같은 내용 재요청 = 처음 결과 그대로 · 처리 중이면 `409 request-in-progress` · 내용이 다르면 `422 idempotency-key-conflict`.
  - `confirmHighValueOrder` — 1억 원 이상은 true 아니면 `400 confirm-high-value-required`.
  - 금액 주문(`orderAmount`) · 소수점 수량은 미국 시장가 전용 · 정규장 시작 ~ 종료 1시간 전만.
- **정정 · 취소** `POST /api/v1/orders/{orderId}/modify` · `/cancel`. **조건주문** 생성 · 목록 · 상세 · 수정 · 취소(`/api/v1/conditional-orders`).
- **주문 전 조회** `GET /api/v1/buying-power`(매수 가능 금액) · `/sellable-quantity`(판매 가능 수량) · `/commissions`(수수료율 — 소수 비율).
- **실시간** 웹소켓 `wss://openapi-ws.tossinvest.com/ws/v1` — 체결 · 호가(전체 스냅샷) · 본인 주문 이벤트(`personal:order`). 60초 간격 PING.
- **속도 제한**(초당): ORDER 10 · ORDER_INFO 6(09:00~09:10 은 3) · ORDER_HISTORY 5 · ACCOUNT 1 · ASSET 5 · MARKET_DATA 15. 응답 헤더 `X-RateLimit-*`.

### 설계를 정하는 제약 (FAQ)
- **모의투자 · 샌드박스 없음**(문서 전체에 언급 0). 전부 실계좌 실거래.
- **유효 토큰은 클라이언트당 1개** — 새로 발급하면 직전 토큰 즉시 무효(`401 token-revoked`). 프로세스가 둘이면 서로를 끊는다 → **토큰을 쥐는 곳은 한 곳**이어야 한다(PC → 중계 서버로 넓힐 때 핵심).
- **허용 IP 필수** — 실행마다 IP 가 바뀌는 환경(서버리스 · 모바일망)은 403. 클라우드 대역이라고 따로 막지는 않는다.
- **데이터 이용 정책**: "투자자 본인의 매매 목적에 한하여 … 비상업적이라도 제3자에게 배포 금지" → 토스에서 받은 시세 · 호가 · 계좌는 **학생 화면에 절대 싣지 않는다**(지금도 학생 시세는 네이버).
- 국내 주문은 계좌의 투자자지시 거래소가 **통합(SOR)** 이어야 접수(`422 investor-exchange-not-integrated`).
- 같은 종목 **반대 방향 미체결**이 있으면 `409 opposite-pending-order-exists`.
- 미국 매수 시 **자동 환전 없음** — 달러 부족이면 `422 insufficient-buying-power`.
- 짧은 시간 대량 반복 주문은 어뷰징으로 **매매 제한**. 미국 레버리지 · 인버스 ETF 는 앱에서 사전 등록 필요(`prerequisite-required`).
- 주문 불가 시간 `422 order-hours-closed`. 주문 조회는 앱 · WTS 로 낸 주문도 포함. 체결은 주문 1건 = 1행(건별 체결은 웹소켓).

### 이 PC 실측 (시세만 · 계좌/주문 주소 미호출)
- 토큰 발급 200(만료 약 24시간) · `prices?symbols=005930` 200(191,600원 · 19:45) · `AAPL` 200(348.44달러) · `market-calendar/KR` 200 → **이 PC 의 공인 IP 는 지금도 허용 목록 통과.**
- `.env.local`: `TOSS_API_KEY`(32자) · `TOSS_SECRET_KEY`(54자) 있음. **`TOSS_OWNER_EMAIL` 비어 있음** → 지금은 소유자 게이트를 아무도 못 지나간다(fail-closed · 의도된 동작이지만 기능을 쓰려면 사용자가 채워야 한다).
- ⚠️ `TOSS_TRADING_ENABLED` 값이 `false   # 실제 주문 실행 게이트(…)` — **줄 끝 주석이 값에 붙어 있다.** 게이트는 반드시 `=== 'true'` 정확 일치로 읽는다(느슨한 참/거짓 판정 금지).

### 앱에 이미 있는 것
- `src/lib/tossQuote.ts` — 토큰(메모리 캐시) + 국내 현재가. 어디에도 연결돼 있지 않음(6월 보존 결정).
- `src/lib/tossOwner.ts` — `assertTossOwner()` 소유자 게이트(fail-closed).
- 주문 · 계좌 코드 0줄. `TOSS_TRADING_ENABLED` 를 읽는 코드 0곳.

## 결정 (대화 순서)
1. 실행 위치 = **C. PC 에서 먼저 → 검증 뒤 폰으로 확장**(2026-12-04).

## 내(에이전트) 제약
- 실제 주문 · 정정 · 취소 호출은 내가 하지 않는다(실거래 체결 금지). 검증은 가짜 응답(목)과 조회 전용 호출로, **첫 실주문은 사용자가 직접** 누른다.
- 키 · 토큰 값은 출력 · 커밋하지 않는다(길이만).

## 첫 실주문 · 추가 실측 (2026-12-05)
- **사용자 첫 실주문 성공**: 14:42:35 KST PSLV 1주 지정가 매도 $17(당시 약 $15) → 토스 200 접수 → 14:43:17 취소 200 접수. 토스 주문 상세 `CANCELED`(orderedAt 14:42:34.658+09:00 · canceledAt 14:43:17.163+09:00). 토요일 오후인데 접수됐다(미국 주식 예약 접수로 보인다 — 체결은 안 됨).
- 하루 상한 누적은 이 주문 22,451원을 센다(취소돼도 '접수된 주문'은 센다 — 설계대로 보수적).
- ⚠️ **끝난 주문 목록의 날짜 조건이 미국 주식 주문을 뺀다**: `status=CLOSED&from=오늘&to=오늘`(KST) · 최근 7일 둘 다 이 주문이 빠졌고, 날짜 조건을 빼면 맨 위에 나왔다. 원인은 확정 못 함(미국 거래일 기준으로 거르는 것으로 추정 — 추정이라 이름표를 단다). 처방: 날짜 조건 없이 `limit=20`(최신순).
- 토스 캔들: 일봉 200개 · 1분봉 200개(최신순으로 옴 → 뒤집어 그림). 미국 일봉 종가는 정규장 종가라, 호가창의 현재가(데이마켓 · 시간외 포함)와 차트 끝 가격이 다를 수 있다(예 GOOGL 일봉 끝 $285.39 · 현재가 $281.83).
- 주말 미국 호가는 1단씩만 왔다(장이 닫혀서) — 정규장에는 10단까지 그린다.
