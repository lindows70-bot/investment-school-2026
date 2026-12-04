// 🟢 토스증권 Open API 클라이언트 토대 — 검증 완료(로컬 IP에서 토큰·시세 정상). 향후 '고정 IP 실거래 러너'의 기반.
//    ⚠️ 토스 Open API는 IP 허용목록 필수(실거래 게이트웨이) → Vercel 서버리스(랜덤 egress IP)에서는 403 'IP not allowed'.
//       따라서 학생 웹앱(Vercel) 시세 경로엔 연결하지 않음(네이버 무료 소스 유지). 고정 IP 환경(선생님 PC·VPS)에서만 호출 가능.
//    인증: OAuth2 Client Credentials(POST /oauth2/token). 시세: GET /api/v1/prices?symbols=005930 → result[].lastPrice(평문 6자리).
//    ⚠️ 시세·종목 조회만(개인정보 아님). 계좌·보유·주문(개인계좌)은 절대 여기서 다루지 않음(tossOwner 게이트 별도).

import { tossClient } from '@/lib/toss/client'

const BASE = 'https://openapi.tossinvest.com'

// 토큰은 lib/toss/client 가 유일하게 쥔다(토스는 유효 토큰이 1개 — 따로 발급하면 서로를 끊는다 · 2026-12-04)
const getToken = () => tossClient().token()

/** 토스 시세로 KR 현재가 조회(6자리 코드). 키 없거나 실패 시 null(=네이버 폴백 안 함). */
export async function getTossKrPrice(code6: string): Promise<number | null> {
  const code = code6.replace(/\.(KS|KQ)$/i, '').replace(/\D/g, '').slice(-6)
  if (!/^\d{6}$/.test(code)) return null
  const token = await getToken()
  if (!token) return null
  try {
    const res = await fetch(`${BASE}/api/v1/prices?symbols=${code}`, {
      headers: { Authorization: `Bearer ${token}` },
      next: { revalidate: 0 },
    })
    if (!res.ok) { console.warn(`[toss] 시세 조회 실패 ${res.status} (${code})`); return null }
    const json = await res.json()
    const raw = json?.result?.[0]?.lastPrice ?? json?.result?.[0]?.price
    const px = typeof raw === 'string' ? Number(raw.replace(/,/g, '')) : Number(raw)
    return isFinite(px) && px > 0 ? px : null
  } catch (e) {
    console.warn('[toss] 시세 조회 예외:', e)
    return null
  }
}
