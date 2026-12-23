/**
 * @role: features — 어드민 멤버십 더미 데이터
 * @rule: 서버 API 연결 전 화면 확인용. 연결하면 이 파일 대신 api/ 호출로 교체
 */
import {
  TIER_ORDER,
  type MemberTierInfo,
  type TierChange,
  type TierCode,
  type TierCriteria,
  type TierDistributionItem,
  type TierHistoryRow,
  type TierHistoryReason,
  type TierHistoryStatus,
} from './membershipTypes';

const pad = (n: number) => String(n).padStart(2, '0');

/** 이번 회차 — 이번 달 YYYY-MM */
export const currentPeriod = (now = new Date()) =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;

/** 기준일 — 지난달 말일 YYYY.MM.DD */
export const baseDate = (now = new Date()) => {
  const d = new Date(now.getFullYear(), now.getMonth(), 0);
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
};

export const DUMMY_CRITERIA: TierCriteria[] = [
  {
    code: 'normal',
    minTotalPaid: 0,
    minRideCount: 0,
    discountRate: 0,
    pointRate: 1,
  },
  {
    code: 'bronze',
    minTotalPaid: 100_000,
    minRideCount: 3,
    discountRate: 1,
    pointRate: 2,
  },
  {
    code: 'gold',
    minTotalPaid: 300_000,
    minRideCount: 8,
    discountRate: 3,
    pointRate: 3,
  },
  {
    code: 'platinum',
    minTotalPaid: 700_000,
    minRideCount: 15,
    discountRate: 5,
    pointRate: 4,
  },
  {
    code: 'diamond',
    minTotalPaid: 1_500_000,
    minRideCount: 30,
    discountRate: 7,
    pointRate: 5,
  },
];

export const DUMMY_DISTRIBUTION: TierDistributionItem[] = [
  { code: 'normal', count: 1240 },
  { code: 'bronze', count: 566 },
  { code: 'gold', count: 271 },
  { code: 'platinum', count: 112 },
  { code: 'diamond', count: 37 },
];

const LAST_NAMES = ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임'];
const FIRST_NAMES = [
  '민준',
  '서연',
  '도윤',
  '하은',
  '지호',
  '수아',
  '예준',
  '지민',
  '현우',
  '유진',
];
const maskName = (i: number) => {
  const first = FIRST_NAMES[(i * 7) % FIRST_NAMES.length];
  return `${LAST_NAMES[i % LAST_NAMES.length]}*${first[1]}`;
};

/** 결정적인 더미 목록 — 새로고침해도 같은 데이터 */
function buildHistory(): TierHistoryRow[] {
  const period = currentPeriod();
  const now = new Date();
  const rows: TierHistoryRow[] = [];
  for (let i = 0; i < 47; i++) {
    const prevIdx = (i * 3) % TIER_ORDER.length;
    const step = i % 5 === 0 ? -1 : i % 3 === 0 ? 0 : 1;
    const currentIdx = Math.min(
      Math.max(prevIdx + step, 0),
      TIER_ORDER.length - 1,
    );
    const change: TierChange =
      currentIdx > prevIdx ? 'up' : currentIdx < prevIdx ? 'down' : 'keep';
    const status: TierHistoryStatus =
      i % 9 === 6 || i % 11 === 7 ? 'pending' : 'applied';
    const reason: TierHistoryReason = i % 13 === 8 ? 'manual' : 'monthly';
    const changedAt = new Date(
      now.getFullYear(),
      now.getMonth(),
      1,
      0,
      (i * 7) % 60,
    );
    rows.push({
      id: String(i + 1),
      userIdx: String(1000 + i * 17),
      name: maskName(i),
      prevTier: TIER_ORDER[prevIdx],
      currentTier: TIER_ORDER[currentIdx],
      period,
      reason,
      totalPaid:
        [45_000, 180_000, 420_000, 860_000, 1_720_000][currentIdx] +
        (i % 7) * 3_000,
      rideCount: [1, 5, 11, 19, 34][currentIdx] + (i % 4),
      change,
      status,
      changedAt: changedAt.toISOString(),
    });
  }
  return rows;
}

export const DUMMY_HISTORY: TierHistoryRow[] = buildHistory();

/** 회원번호로 조회 — 목록에 있는 회원만 찾음 */
export const findDummyMember = (userIdx: string): MemberTierInfo | null => {
  const row = DUMMY_HISTORY.find((r) => r.userIdx === userIdx.trim());
  if (!row) return null;
  return {
    userIdx: row.userIdx,
    name: row.name,
    tier: row.currentTier as TierCode,
    period: row.period,
    totalPaid: row.totalPaid,
    rideCount: row.rideCount,
  };
};
