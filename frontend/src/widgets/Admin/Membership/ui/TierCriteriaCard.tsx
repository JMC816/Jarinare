/**
 * @role: widgets — 등급 기준·혜택 (산정 조건·할인율·적립률 편집)
 * @rule: 편집 중인 값만 가짐. 저장은 onSave 로 위임
 */
import { useEffect, useState } from 'react';
import {
  TIER_META,
  type TierCriteria,
} from '@/features/Admin/Membership/model/membershipTypes';
import { TierLabel } from './TierLabel';

interface Props {
  saved: TierCriteria[];
  canManage: boolean;
  onSave: (next: TierCriteria[]) => void;
}

type Field = 'minTotalPaid' | 'minRideCount' | 'discountRate' | 'pointRate';
type Draft = Record<Field, string>;

const toDraft = (c: TierCriteria): Draft => ({
  minTotalPaid: String(c.minTotalPaid),
  minRideCount: String(c.minRideCount),
  discountRate: String(c.discountRate),
  pointRate: String(c.pointRate),
});

/** 입력값 검사 — 문제가 있으면 안내 문구, 없으면 null */
function validate(rows: TierCriteria[]): string | null {
  for (const r of rows) {
    const label = TIER_META[r.code].label;
    for (const [key, name] of [
      ['discountRate', '할인율'],
      ['pointRate', '적립률'],
    ] as const) {
      if (!Number.isFinite(r[key]) || r[key] < 0 || r[key] > 100) {
        return `${label} ${name}은 0~100 사이로 입력해 주세요.`;
      }
    }
    if (!Number.isInteger(r.minTotalPaid) || r.minTotalPaid < 0)
      return `${label} 누적 결제 금액을 확인해 주세요.`;
    if (!Number.isInteger(r.minRideCount) || r.minRideCount < 0)
      return `${label} 예매 횟수를 확인해 주세요.`;
  }
  // 브론즈부터는 아래 등급보다 조건이 높아야 함
  for (let i = 2; i < rows.length; i++) {
    const [low, high] = [rows[i - 1], rows[i]];
    if (
      high.minTotalPaid <= low.minTotalPaid ||
      high.minRideCount <= low.minRideCount
    ) {
      return `${TIER_META[high.code].label} 조건은 ${TIER_META[low.code].label}보다 높아야 해요.`;
    }
  }
  return null;
}

export function TierCriteriaCard({ saved, canManage, onSave }: Props) {
  const [drafts, setDrafts] = useState<Draft[]>(() => saved.map(toDraft));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setDrafts(saved.map(toDraft));
  }, [saved]);

  const dirty = drafts.some(
    (d, i) => JSON.stringify(d) !== JSON.stringify(toDraft(saved[i])),
  );

  const change = (i: number, field: Field, value: string) => {
    const cleaned =
      field === 'discountRate' || field === 'pointRate'
        ? value.replace(/[^\d.]/g, '')
        : value.replace(/\D/g, '');
    setDrafts((prev) =>
      prev.map((d, j) => (j === i ? { ...d, [field]: cleaned } : d)),
    );
    setError(null);
    setNotice(null);
  };

  const revert = () => {
    setDrafts(saved.map(toDraft));
    setError(null);
    setNotice(null);
  };

  const save = () => {
    const next = saved.map((s, i) => ({
      ...s,
      minTotalPaid: Number(drafts[i].minTotalPaid || 0),
      minRideCount: Number(drafts[i].minRideCount || 0),
      discountRate: Number(drafts[i].discountRate || 0),
      pointRate: Number(drafts[i].pointRate || 0),
    }));
    const message = validate(next);
    if (message) {
      setError(message);
      return;
    }
    onSave(next);
    setNotice('저장했어요.');
  };

  const input = (
    i: number,
    field: Field,
    width: string,
    placeholder: string,
  ) => (
    <input
      value={drafts[i][field]}
      onChange={(e) => change(i, field, e.target.value)}
      disabled={!canManage}
      inputMode="decimal"
      placeholder={placeholder}
      className={`${width} h-9 rounded-md border border-gray-200 bg-gray-50 px-3 text-right text-sm text-gray-800 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue disabled:text-gray-400`}
    />
  );

  return (
    <section className="rounded-lg border border-gray-100 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-start justify-between">
        <div>
          <h2 className="text-md font-bold text-gray-800">등급 기준·혜택</h2>
          <p className="mt-0.5 text-tiny text-gray-400">
            등급별 산정 조건과 할인율·적립률을 정해요
          </p>
        </div>
        {canManage && (
          <div className="flex gap-2">
            <button
              onClick={revert}
              disabled={!dirty}
              className="h-10 rounded-md border border-gray-200 bg-gray-100 px-4 text-sm font-semibold text-gray-700 hover:bg-gray-200 disabled:opacity-50"
            >
              되돌리기
            </button>
            <button
              onClick={save}
              disabled={!dirty}
              className="h-10 rounded-md bg-blue px-5 text-sm font-bold text-white hover:bg-blue/90 disabled:opacity-50"
            >
              저장
            </button>
          </div>
        )}
      </div>

      <div className="mb-4 flex items-center gap-2 rounded-lg bg-lightBlue px-4 py-3 text-sm text-blue">
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="11" x2="12" y2="16" />
          <line x1="12" y1="8" x2="12.01" y2="8" />
        </svg>
        할인율·적립률은 저장 즉시 다음 결제부터, 조건은 다음 재계산(매달 1일
        0시)부터 반영돼요.
      </div>

      {(error || notice) && (
        <p className={`mb-3 text-sm ${error ? 'text-red' : 'text-green'}`}>
          {error ?? notice}
        </p>
      )}

      <table className="w-full text-left">
        <thead>
          <tr className="border-b border-gray-100 text-base font-semibold text-gray-400">
            <th className="w-[15%] px-4 py-2.5">등급</th>
            <th className="w-[30%] px-4 py-2.5">조건 · 누적 결제 금액</th>
            <th className="w-[22%] px-4 py-2.5">조건 · 예매 횟수</th>
            <th className="w-[16%] px-4 py-2.5">할인율</th>
            <th className="w-[17%] px-4 py-2.5">적립률</th>
          </tr>
        </thead>
        <tbody>
          {saved.map((row, i) => (
            <tr
              key={row.code}
              className="border-b border-gray-50 text-base text-gray-700"
            >
              <td className="px-4 py-3">
                <TierLabel tier={row.code} className="text-base" />
              </td>
              {row.code === 'normal' ? (
                <td colSpan={2} className="px-4 py-3 text-base text-gray-400">
                  기본 등급 · 조건 없음
                </td>
              ) : (
                <>
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-2">
                      {input(i, 'minTotalPaid', 'w-40', '금액')} 원 이상
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-2">
                      {input(i, 'minRideCount', 'w-24', '0')} 회 이상
                    </span>
                  </td>
                </>
              )}
              <td className="px-4 py-3">
                <span className="flex items-center gap-2">
                  {input(i, 'discountRate', 'w-20', '0')} %
                </span>
              </td>
              <td className="px-4 py-3">
                <span className="flex items-center gap-2">
                  {input(i, 'pointRate', 'w-20', '0')} %
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
