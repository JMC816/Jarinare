/**
 * @role: widgets — 회원 조회 (회원번호로 등급과 산정 기준 보기)
 * @rule: 조회 방법은 onLookup 으로 위임 (지금은 더미 데이터)
 */
import { useState } from 'react';
import {
  TIER_META,
  TIER_ORDER,
  type MemberTierInfo,
  type TierCriteria,
} from '@/features/Admin/Membership/model/membershipTypes';
import { TierLabel } from './TierLabel';

interface Props {
  criteria: TierCriteria[];
  onLookup: (userIdx: string) => MemberTierInfo | null;
}

type Result =
  | { kind: 'idle' }
  | { kind: 'notFound'; idx: string }
  | { kind: 'found'; member: MemberTierInfo };

export function MemberLookupCard({ criteria, onLookup }: Props) {
  const [idx, setIdx] = useState('');
  const [result, setResult] = useState<Result>({ kind: 'idle' });

  const lookup = () => {
    const value = idx.trim();
    if (!/^\d+$/.test(value)) return;
    const member = onLookup(value);
    setResult(
      member ? { kind: 'found', member } : { kind: 'notFound', idx: value },
    );
  };

  return (
    <section className="flex flex-col rounded-lg border border-gray-100 bg-white p-5 shadow-sm">
      <h2 className="mb-4 text-md font-bold text-gray-800">회원 조회</h2>

      <div className="mb-4 flex gap-2">
        <input
          value={idx}
          onChange={(e) => setIdx(e.target.value.replace(/\D/g, ''))}
          onKeyDown={(e) => e.key === 'Enter' && lookup()}
          placeholder="회원번호(idx)"
          inputMode="numeric"
          className="h-10 min-w-0 flex-1 rounded-md border border-gray-200 bg-gray-50 px-4 text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-blue"
        />
        <button
          onClick={lookup}
          disabled={!idx.trim()}
          className="h-10 shrink-0 rounded-md bg-blue px-5 text-sm font-bold text-white hover:bg-blue/90 disabled:opacity-50"
        >
          조회
        </button>
      </div>

      <div className="flex flex-1 flex-col justify-center rounded-lg bg-gray-50 p-4">
        {result.kind === 'idle' && (
          <p className="text-center text-base leading-relaxed text-gray-500">
            회원번호를 입력하면
            <br />이 회원의 등급과 산정 기준을 보여줘요.
          </p>
        )}
        {result.kind === 'notFound' && (
          <p className="text-center text-base text-gray-500">
            회원번호 {result.idx} 회원을 찾을 수 없어요.
          </p>
        )}
        {result.kind === 'found' && (
          <MemberResult member={result.member} criteria={criteria} />
        )}
      </div>
    </section>
  );
}

function MemberResult({
  member,
  criteria,
}: {
  member: MemberTierInfo;
  criteria: TierCriteria[];
}) {
  const nextCode = TIER_ORDER[TIER_ORDER.indexOf(member.tier) + 1];
  const next = nextCode ? criteria.find((c) => c.code === nextCode) : undefined;
  const lackPaid = next ? Math.max(next.minTotalPaid - member.totalPaid, 0) : 0;
  const lackRide = next ? Math.max(next.minRideCount - member.rideCount, 0) : 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-base font-bold text-gray-900">
          {member.name}{' '}
          <span className="text-sm font-normal text-gray-400">
            [{member.userIdx}]
          </span>
        </span>
        <TierLabel tier={member.tier} plainNormal className="text-base" />
      </div>
      <dl className="grid grid-cols-[96px_1fr] gap-y-1.5 text-base">
        <dt className="text-gray-400">산정 기간</dt>
        <dd className="text-gray-700">{member.period}</dd>
        <dt className="text-gray-400">누적 결제 금액</dt>
        <dd className="text-gray-700">{member.totalPaid.toLocaleString()}원</dd>
        <dt className="text-gray-400">예매 횟수</dt>
        <dd className="text-gray-700">{member.rideCount}회</dd>
      </dl>
      <p className="border-t border-gray-200 pt-3 text-tiny text-gray-500">
        {next
          ? `${TIER_META[next.code].label}까지 ${
              lackPaid || lackRide
                ? [
                    lackPaid && `${lackPaid.toLocaleString()}원`,
                    lackRide && `${lackRide}회`,
                  ]
                    .filter(Boolean)
                    .join(' · ') + ' 남았어요.'
                : '조건을 채웠어요. 다음 재계산 때 승급돼요.'
            }`
          : '가장 높은 등급이에요.'}
      </p>
    </div>
  );
}
