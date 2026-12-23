/**
 * @role: widgets — 등급 분포 (등급별 회원 수·비율 막대)
 */
import {
  TIER_META,
  type TierDistributionItem,
} from '@/features/Admin/Membership/model/membershipTypes';
import { TierLabel } from './TierLabel';

interface Props {
  items: TierDistributionItem[];
}

export function TierDistributionCard({ items }: Props) {
  const total = items.reduce((sum, i) => sum + i.count, 0);
  const percent = (count: number) =>
    total ? Math.round((count / total) * 1000) / 10 : 0;

  return (
    <section className="rounded-lg border border-gray-100 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-md font-bold text-gray-800">등급 분포</h2>
        <span className="text-tiny text-gray-400">
          전체 회원 {total.toLocaleString()}명 · 이번 회차 기준
        </span>
      </div>

      <ul className="flex flex-col gap-3">
        {items.map((item) => {
          const pct = percent(item.count);
          return (
            <li key={item.code} className="flex items-center gap-4">
              <TierLabel
                tier={item.code}
                plainNormal
                className="w-24 text-base"
              />
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-gray-100">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.max(pct, item.count ? 2 : 0)}%`,
                    backgroundColor: TIER_META[item.code].color,
                  }}
                />
              </div>
              <span className="w-28 text-right text-base">
                <span className="font-bold text-gray-900">
                  {item.count.toLocaleString()}명
                </span>{' '}
                <span className="text-tiny text-gray-400">({pct}%)</span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
