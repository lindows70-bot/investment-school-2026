# 📁 설계 문서 인덱스

기능별 설계·결정 기록. 여기는 **"만드는 도중의 계획·미결·근거"**를 담는다.

| 어디 | 무엇 |
|---|---|
| `CLAUDE.md` | **원칙·반복 함정·현재 상태**만. 매 세션 로딩되므로 얇게 유지한다 |
| `docs/history/2026-0N.md` | **완료된 기능의 상세 기록**(무엇을 왜 그렇게 만들었나). 2026-08-03에 CLAUDE.md 433k자에서 분리 — 274개 섹션 전량 보존 |
| `docs/<기능>/` (아래) | 만드는 도중의 계획·미결·기각 근거 |
| `docs/reference/` | **정적 참조** — 린치 엔진 알고리즘(`lynch-engine.md`) · 테이블·학생·외부 소스·캐시 키(`data-model.md`). 2026-09-17 CLAUDE.md 에서 분리(486→370줄) |

## 3종 산출물 규약

| 파일 | 무엇 | 언제 |
|---|---|---|
| `plan.md` | 무엇을 왜 만드나 + 데이터 원천 + 계산 규칙 + 정직 캐비엇 | 착수 전 (필수) |
| `checklist.md` | 체크박스 작업 목록 (Phase 0 실측 → 구현 → 검증 → 배포) | 착수 전 (다단계면 필수) |
| `context-notes.md` | 작업 중 내린 결정과 **그 이유** — 특히 **기각한 안과 근거** | 진행 중 계속 append |

실제 문서들은 9~30줄이다. **무거워서 안 지켜진 게 아니라 착수 시점에 만들 계기가 없어서 빠졌다** → `.claude/skills/feature-kickoff` 스킬이 착수 때 세 개를 함께 만든다.

⚠️ **작은 작업엔 만들지 않는다.** 버그 수정 1건·문구 교체·이미 설계된 기능의 후속 패치는 CLAUDE.md 기록만으로 충분하다. 기준: **Phase 0 데이터 실측이 필요하거나, 화면·라우트를 새로 만들거나, 세션을 넘길 가능성이 있으면** 만든다.

## 왜 `context-notes.md`가 가장 중요한가

다음 세션(사람이든 에이전트든)이 가장 비싸게 다시 알아내는 것은 코드가 아니라 **"왜 그 안을 버렸나"**다. 이 프로젝트에서 실제로 값이 컸던 기록:
- 제미나이·유튜브 제안 중 **기각한 것과 근거**(가짜 정밀·하드코딩·자동매매·중복 구현)
- 외부 API **실측 판정표**(어떤 엔드포인트가 환각이었나, 어떤 필드가 실제 키였나)
- 임계값을 그 숫자로 정한 이유

기각 근거가 없으면 다음 세션이 같은 안을 다시 제안하고, 같은 실측을 다시 한다.

## 문서 목록

| 폴더 | 기능 | plan | check | notes |
|---|---|:--:|:--:|:--:|
| `bonds` | 📜 채권 축 (듀레이션 나침반) | ✅ | | |
| `blackrock-tracker` | 🏛️ 블랙록 13F 트래커 | ✅ | | |
| `correlation-radar` | 🕸️ 이종 자산 상관 수렴 레이더 | ✅ | | |
| `coin-lab` | 🪙 코인 랩 보강 — 답 한 줄·메이어 야후 일봉·브리핑 🪙 줄·글자 토큰 (2026-09-24) | | | ✅ |
| `crypto-funding` | 🪙 크립토 펀딩비·OI 과열 레이더 | ✅ | | |
| `dilution-alert` | 🚨 DART 희석 경보 | ✅ | ✅ | |
| `etf-alternative` | 🔬 ETF 분산 대안 | ✅ | ✅ | ✅ |
| `etf-xray` | 🔬 ETF 투시경 Look-Through | ✅ | | |
| `event-calendar` | 📅 내 종목 이벤트 캘린더 | ✅ | ✅ | |
| `fidelity-cycle` | 🌐 글로벌 비즈니스 사이클 | ✅ | | |
| `leverage-radar` | 🚨 개인 빚투 레이더 | ✅ | | |
| `marks-cycle` | 🕰️ 하워드 막스 시계추 | ✅ | | |
| `real-estate` | 🏠 부동산 인텔리전스 (5단계) | ✅ | ✅ | ✅ |
| `redevelopment` | 🏗️ 서울 정비사업 레이더 | ✅ | | |
| `research-report` | 📄 종목 리서치 리포트 | ✅ | | |
| `earnings-report` | 📑 실적 리포트(SEC 8-K 원문 자동 수집·요약) | ✅ | ✅ | ✅ |
| `season-navigator` | 🧭 4계절 매크로 내비게이터 | | ✅ | ✅ |
| `sector-rotation` | 🧭 섹터 로테이션 시계 | ✅ | | |
| `security` | 🔒 보안 전수 점검 — 영역별 판정·고친 것·사용자 실행 SQL·미해결 목록(`2026-10-05-audit.md`) | | | |
| `reviews` | 🔍 외부 리뷰 요청서 — 쿨다운 뒤 Codex 에 보낼 범위·질문·명령(`2026-10-11-codex-judgment-logic.md`) · 결과도 여기에 · 유튜브 인용 수치 7종의 출처 역추적 감사(`2026-08-30-유튜브-인용수치-파이프라인-감사.md`) | | | |
| `screen-legibility` | 📐 화면 가독성 — 글자 크기·색 역할·좁은 폭 실측 탐지기(`narrow-width-probe.md`) | ✅ | ✅ | ✅ |
| `signal-report` | 📋 앱 신호 성적표 | ✅ | ✅ | ✅ |
| `tax-helper` | 💸 연말 절세 도우미 | ✅ | ✅ | ✅ |
| `connective-tissue` | 🔗 연결 조직 (화면 사이의 다리 — 종목 액션 칩·딥링크) | ✅ | ✅ | |
| `fcf-nature` | 💵 고FCF 성격 구분 (mirage·volatile — TTM vs 다년 평균) | ✅ | ✅ | ✅ |
| `student-mode` | 🎒 학생 간단 모드 `/s` — 홈·내 자산·리그·배우기·기록하기·역할별 착지·폰 앱 (1~5단계, phase1~4-plan · 측정 `scripts/student-mode-report.mjs`) | ✅ | ✅ | ✅ |
| `unified-reco` | 🎯 통합 추천 엔진 | ✅ | | ✅ |
| `us-smart-money` | 🇺🇸 미국 스마트머니 — 큰돈은 어디로 (1절 내부자 매수 스캐너 · 4개 보고서 순차) | ✅ | ✅ | ✅ |
| `weekly-student-report` | 📄 학생별 주간 리포트 | ✅ | | |
| `win-lose` | ⚔️ 승패 해부실 | ✅ | | |

빈 칸은 **소급 생성하지 않는다** — 완료된 기능의 결정·근거는 CLAUDE.md에 이미 더 자세히 있고, 전부 체크된 형식 파일을 21개 늘리는 건 문서가 아니라 의식(ceremony)이다. 규약은 **다음 기능부터** 적용한다.

## 문서에 없는 것

- **완료 기록·함정 사전** → `CLAUDE.md`(3,500줄·⚠️ 300개)
- **절차 자동화** → `.claude/skills/`(deploy-verify·backtest-autopsy·feature-kickoff)
- **커밋 시 기계적 검사** → `scripts/precommit-guard.mjs`
- `hi52-radar/` — 🐎 신고가 레이더('달리는 말') — Phase 0 백테스트 완료·승인 대기
- `exit-plan/` — 🚪 출구 플랜(보유 종목 매도 계획: 샹들리에 이익 보호선·최후 방어선·매도 압력 집계)
- [monthly-pnl](monthly-pnl/) — 진짜 월별 손익 시계열(캔들 이력 재구성 · 대시보드 토글)
- [real-yield](real-yield/) — 🧮 금리 3형제(명목=실질+BEI 분해 · FRED 실측 · 채권 축 동승)
- [preferred-stock](preferred-stock/plan.md) — 🏛️ 우선주 축(Strategy 우선주 4종) · 보통주 배당 잣대 분리 · 2026-08-22
- [bonds-upgrade](bonds-upgrade/plan.md) — 📜 채권편 강화(곡선·역전 경보·인하 사이클·조건부 상관·YCC) · 2026-08-22
- [cme-cot](cme-cot/context-notes.md) — 🏛️ CME 기관 포지셔닝(CFTC COT) · 영상 주장 검증 판정표 · 2026-08-23
- [dmi-video](dmi-video/context-notes.md) — 🧭 DMI 매매법 영상 주장 검증(일봉·60분봉 2프레임 · 기각 판정표) · 2026-08-29
- [fed-decoder](fed-decoder/context-notes.md) — 🏛️ 연준 디코더(FOMC→잭슨홀·증언 앵커 확장) · 결정·한계·⏳9/16 할 일 · 2026-08-29
- [cci-video](cci-video/context-notes.md) — 📐 CCI×이평선 영상 검증(기각) + 앱의 미검증 cciCross100 발견 · 2026-08-29
- [student-return](student-return/plan.md) — 🎒 학생 복귀 2단계(접속 2주 1회에서 출발 · 설치 앱 로그인 유지 · 온보딩 카드 · 주간 순위 스냅샷 · 선생님 소식 문구) · 2026-10-09
- [reviews/2026-10-09-upgrade-review](reviews/2026-10-09-upgrade-review.md) — 🔭 전체 검토(문서·코드·화면·접속 기록) → 결함 10건·결정·권고 순서 · 2026-10-09
- [crisis-signal](crisis-signal/plan.md) — 🚦 위기 신호등(간편 모드 홈 · 등 9개 = 돈줄 3 + 거품 6 · 기존 판정 재사용 + 설비투자÷번 돈·FINRA 미국 빚·야데니 모델 · VIX 1990년부터 차트 · 바닥 신호 5칸 · 종합은 개수만) · 2026-11-21
- [six-assets](six-assets/plan.md) — 🧭 6대 자산 현황판(간편 시장 '6대 자산' 탭) · 자산 날씨 · 1년 레이스 · 회전 지도 · 관계도 · 교과서 vs 요즘 · 계절 나침반(투자 시계) · 힌트(값에서만)
- [toss-trading](toss-trading/plan.md) — 💹 토스 주문 창구(선생님 PC 전용 `/trade` · 다섯 문 · 주문표 → 길게 눌러 보내기 · PC 파일 기록 · 자동 주문 없음) · 토스 공식 명세 1.2.32 실측 판정표 · 구현 계획 · 2026-12-04
- [outlook](outlook/plan.md) — 🌡️ 내다보기(막스 온도계 → 온도가 비슷했던 과거의 3 · 6 · 12개월 뒤 실제 성적 · 쌓고 → 쓰기 시나리오 · 버틸 수 있나 · 전향 성적표) · 기획 2026-12-01
- [guru-add-5](guru-add-5/plan.md) — 🐳 거장 추적 9 → 14명(우드 · 막스 · 버리 · 튜더 존스 · 그리핀) · 13F 를 주식/풋·콜/채권으로 갈라 읽기 · 묵은 신고 · 분산형 운용사는 점수에서 제외 · EDGAR 실측 판정표
