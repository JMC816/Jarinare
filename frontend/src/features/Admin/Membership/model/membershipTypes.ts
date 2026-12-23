/**
 * @role: features — 어드민 멤버십 타입·등급 표시 정보
 * @rule: 타입과 상수만 담당 (서버 연결 전까지 화면은 더미 데이터 사용)
 */

export type TierCode = 'normal' | 'bronze' | 'gold' | 'platinum' | 'diamond';

/** 낮은 등급 → 높은 등급 순 */
export const TIER_ORDER: TierCode[] = [
  'normal',
  'bronze',
  'gold',
  'platinum',
  'diamond',
];

export const TIER_META: Record<TierCode, { label: string; color: string }> = {
  normal: { label: '일반', color: '#9CA3AF' },
  bronze: { label: '브론즈', color: '#C0834F' },
  gold: { label: '골드', color: '#E2B33A' },
  platinum: { label: '플래티넘', color: '#6BA5B4' },
  diamond: { label: '다이아몬드', color: '#7C5CFC' },
};

/** 등급 기준·혜택 — 일반은 조건 없음(0) */
export interface TierCriteria {
  code: TierCode;
  /** 누적 결제 금액 (원 이상) */
  minTotalPaid: number;
  /** 예매 횟수 (회 이상) */
  minRideCount: number;
  /** 할인율 (%) */
  discountRate: number;
  /** 적립률 (%) */
  pointRate: number;
}

export interface TierDistributionItem {
  code: TierCode;
  count: number;
}

export type TierChange = 'up' | 'keep' | 'down';
export type TierHistoryStatus = 'applied' | 'pending';
export type TierHistoryReason = 'monthly' | 'manual';

export const CHANGE_LABEL: Record<TierChange, string> = {
  up: '승급',
  keep: '유지',
  down: '강등',
};

export const STATUS_LABEL: Record<TierHistoryStatus, string> = {
  applied: '반영됨',
  pending: '반영 대기',
};

export const REASON_LABEL: Record<TierHistoryReason, string> = {
  monthly: '월간 산정',
  manual: '수동 변경',
};

/** 회원 등급 조회 목록 1줄 */
export interface TierHistoryRow {
  id: string;
  userIdx: string;
  /** 가린 이름 (예: 홍*동) */
  name: string;
  prevTier: TierCode;
  currentTier: TierCode;
  /** 산정 기간 YYYY-MM */
  period: string;
  reason: TierHistoryReason;
  totalPaid: number;
  rideCount: number;
  change: TierChange;
  status: TierHistoryStatus;
  /** ISO */
  changedAt: string;
}

/** 회원 조회 결과 */
export interface MemberTierInfo {
  userIdx: string;
  name: string;
  tier: TierCode;
  period: string;
  totalPaid: number;
  rideCount: number;
}
