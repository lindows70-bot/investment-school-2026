'use client'
// 학생 시장 화면(/s/market) — 국내/미국/코인 탭(주소 ?tab=us|coin 로 유지, 국내가 기본). 카드마다 자기 원천 상태(불러오는 중·못 가져옴·없음)를 따로 보인다.
//   한 번 연 탭만 그린다(연 뒤엔 숨겨 둔 채 유지 = 다시 불러오지 않음). 무거운 카드(순매매·아래쪽 요약)는 화면에 들어올 때 부른다.
//   하단 탭 추가·홈 연결은 3단계 — 지금은 주소로만 들어온다.
import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { FS, SP } from '@/lib/theme'
import type { KrBoardResp, OverviewResp } from '@/lib/marketScreen'
import { useJson, type JsonResult } from '@/app/components/student/useJson'
import { useInView } from '@/app/components/student/useInView'
import { noteStyle, useKstToday, type FxResp } from '@/app/components/student/home/homeUi'
import { PageHead, Segment } from '@/app/components/student/ui'   // 리디자인(2026-10-09 · docs/student-design) — 홈과 같은 머리·구간 선택
import KrIndexBoard from '@/app/components/student/market/KrIndexBoard'
import FlowCard from '@/app/components/student/market/FlowCard'
import KrMovers from '@/app/components/student/market/KrMovers'
import KrIndustry from '@/app/components/student/market/KrIndustry'
import KrNews from '@/app/components/student/market/KrNews'
import StrongSectors from '@/app/components/student/market/StrongSectors'
import UsPanel from '@/app/components/student/market/UsPanel'
import CoinPanel from '@/app/components/student/market/CoinPanel'
import CoinCharts from '@/app/components/student/market/CoinCharts'
import FearGreedYear from '@/app/components/student/market/FearGreedYear'
import FxTrendCard from '@/app/components/student/market/FxTrendCard'
import SixAssetsPanel from '@/app/components/student/market/SixAssetsPanel'

type Tab = 'kr' | 'us' | 'coin' | 'six'
// '6대 자산'(2026-12-01 사용자 요청 · docs/six-assets) — 주식 · 채권 · 부동산 · 원자재 · 암호화폐 · 외환을 한 판에서 비교
const TABS: { key: Tab; label: string }[] = [{ key: 'kr', label: '국내' }, { key: 'us', label: '미국' }, { key: 'coin', label: '코인' }, { key: 'six', label: '6대 자산' }]
const parseTab = (v: string | null): Tab => (v === 'us' || v === 'coin' || v === 'six' ? v : 'kr')

// 폰이 기본, 769px↑ 만 덮어쓴다 — 기본값 + min-width 하나라 두 조건이 정확한 여집합이다
const CSS = `
  .mk-two { display: grid; grid-template-columns: minmax(0, 1fr); gap: ${SP.lg}px; align-items: start }
  .mk-idx-v { font-size: ${FS.body}px }
  @media (min-width: 769px) {
    .mk-two { grid-template-columns: repeat(2, minmax(0, 1fr)) }
    .mk-idx-v { font-size: ${FS.lg}px }
  }
`

export default function StudentMarket() {
  // useSearchParams 는 Suspense 경계 안에서만 정적 생성이 된다(Next 14)
  return (
    <Suspense fallback={<p style={noteStyle()}>불러오는 중이에요…</p>}>
      <MarketScreen />
    </Suspense>
  )
}

function MarketScreen() {
  const params = useSearchParams()
  const router = useRouter()
  const tab = parseTab(params.get('tab'))
  const [opened, setOpened] = useState<Tab[]>([tab])
  useEffect(() => { setOpened(p => (p.includes(tab) ? p : [...p, tab])) }, [tab])
  const pick = (t: Tab) => router.replace(t === 'kr' ? '/s/market' : `/s/market?tab=${t}`, { scroll: false })
  const today = useKstToday()

  // 요즘 강한 분야(국내)와 아래 요약 카드가 같은 응답을 쓴다 — 둘 중 하나가 화면에 들어오면 한 번 부른다
  const [ovRefA, seenA] = useInView<HTMLElement>()
  const [ovRefB, seenB] = useInView<HTMLDivElement>()
  const overview = useJson<OverviewResp>('/api/market-board/overview', { enabled: seenA || seenB })
  const appFx = useJson<FxResp>('/api/exchange-rate', { enabled: seenB })   // 환율 카드가 '내 자산 등 다른 화면' 환율과 다를 때만 이유를 적는다

  const panel = (t: Tab) => ({ display: tab === t ? 'flex' : 'none', flexDirection: 'column', gap: SP.lg } as const)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: SP.lg }}>
      <style>{CSS}</style>
      <PageHead title="시장" today={today} />
      <Segment label="시장 종류" options={TABS} value={tab} onChange={pick} />

      {opened.includes('kr') && <div style={panel('kr')}><KrPanel overview={overview} ovRef={ovRefA} /></div>}
      {opened.includes('us') && <div style={panel('us')}><UsPanel /></div>}
      {/* 코인 탭 = 주요 코인 차트(위) + 눈에 띈 종목 순위(아래) — 전엔 순위표만 있어 비트코인·리플 차트를 볼 수 없었다(2026-11-14 사용자 요청) */}
      {opened.includes('coin') && <div style={panel('coin')}><CoinCharts /><CoinPanel /></div>}
      {opened.includes('six') && <div style={panel('six')}><SixAssetsPanel /></div>}

      {/* 세 탭 공통 — 공포·탐욕(국내·미국 탭은 미국 주식, 코인 탭은 코인이 먼저) · 환율 추이 */}
      <div ref={ovRefB} className="mk-two">
        <FearGreedYear overview={overview} active={seenB} defaultSide={tab === 'coin' ? 'coin' : 'us'} />
        <FxTrendCard overview={overview} appFx={appFx} />
      </div>
    </div>
  )
}

function KrPanel({ overview, ovRef }: { overview: JsonResult<OverviewResp>; ovRef: (el: HTMLElement | null) => void }) {
  const kr = useJson<KrBoardResp>('/api/market-board/kr')   // 지수·투자자별·등락 수·특징종목·업종·뉴스를 한 응답으로(첫 화면이라 바로)
  return (
    <>
      <KrIndexBoard kr={kr} />
      <FlowCard />
      <div className="mk-two">
        <KrMovers kr={kr} />
        <KrIndustry kr={kr} />
      </div>
      <div className="mk-two">
        <StrongSectors overview={overview} inViewRef={ovRef} />
        <KrNews kr={kr} />
      </div>
    </>
  )
}
