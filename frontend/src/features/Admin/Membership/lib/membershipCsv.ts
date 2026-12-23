/**
 * @role: features — 회원 등급 목록 CSV 내려받기
 * @rule: 파일 만들기·다운로드만 담당 (엑셀에서 한글이 깨지지 않게 BOM 포함)
 */
import {
  CHANGE_LABEL,
  REASON_LABEL,
  STATUS_LABEL,
  TIER_META,
  type TierHistoryRow,
} from '../model/membershipTypes';

/** 엑셀이 UTF-8 로 읽도록 파일 맨 앞에 붙이는 표시 */
const BOM = String.fromCharCode(0xfeff);

const HEADERS = [
  '회원번호',
  '이름',
  '이전 등급',
  '현재 등급',
  '산정 기간',
  '사유',
  '누적 결제 금액',
  '예매 횟수',
  '변동',
  '상태',
  '변경 일시',
];

/** 쉼표·따옴표·줄바꿈이 있으면 따옴표로 감싼다 */
const cell = (value: string | number) => {
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const pad = (n: number) => String(n).padStart(2, '0');
const formatDateTime = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const toTierHistoryCsv = (rows: TierHistoryRow[]): string => {
  const lines = rows.map((r) =>
    [
      r.userIdx,
      r.name,
      TIER_META[r.prevTier].label,
      TIER_META[r.currentTier].label,
      r.period,
      REASON_LABEL[r.reason],
      r.totalPaid,
      r.rideCount,
      CHANGE_LABEL[r.change],
      STATUS_LABEL[r.status],
      formatDateTime(r.changedAt),
    ]
      .map(cell)
      .join(','),
  );
  return [HEADERS.join(','), ...lines].join('\r\n');
};

export const downloadTierHistoryCsv = (
  rows: TierHistoryRow[],
  fileName: string,
) => {
  const blob = new Blob([BOM + toTierHistoryCsv(rows)], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
};
