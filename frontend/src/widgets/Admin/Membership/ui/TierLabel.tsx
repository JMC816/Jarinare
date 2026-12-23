/**
 * @role: widgets — 등급 표시 (색 점 + 등급 이름)
 */
import {
  TIER_META,
  type TierCode,
} from '@/features/Admin/Membership/model/membershipTypes';

interface Props {
  tier: TierCode;
  /** 일반 등급 글자를 회색 대신 기본색으로 */
  plainNormal?: boolean;
  className?: string;
}

export function TierLabel({
  tier,
  plainNormal = false,
  className = '',
}: Props) {
  const { label, color } = TIER_META[tier];
  const textColor =
    tier === 'normal' ? (plainNormal ? '#374151' : '#6B7280') : color;
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap font-semibold ${className}`}
      style={{ color: textColor }}
    >
      <span
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: color }}
      />
      {label}
    </span>
  );
}
