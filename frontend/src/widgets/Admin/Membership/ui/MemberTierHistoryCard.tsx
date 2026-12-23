/**
 * @role: widgets — 회원 등급 조회 (산정 결과 목록·필터·페이지·CSV)
 * @rule: 목록 데이터는 props 로 받고, 필터·선택·페이지 상태만 가짐
 */
import { useEffect, useMemo, useState } from 'react';
import {
  CHANGE_LABEL,
  REASON_LABEL,
  STATUS_LABEL,
  TIER_META,
  TIER_ORDER,
  type TierChange,
  type TierCode,
  type TierHistoryRow,
  type TierHistoryStatus,
} from '@/features/Admin/Membership/model/membershipTypes';
import { downloadTierHistoryCsv } from '@/features/Admin/Membership/lib/membershipCsv';
import { Checkbox } from '@/shared/ui/Checkbox';
import { TierLabel } from './TierLabel';

interface Props {
  rows: TierHistoryRow[];
  baseDate: string;
  period: string;
}

/** 한 페이지 인원 선택지 — 신고 관리와 같게 */
const PAGE_SIZES = [10, 20, 50] as const;
const CHANGE_TABS: Array<TierChange | 'all'> = ['all', 'up', 'keep', 'down'];

const pad = (n: number) => String(n).padStart(2, '0');
const formatDateTime = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function ChangeMark({ change }: { change: TierChange }) {
  if (change === 'up')
    return <span className="font-semibold text-blue">▲ 승급</span>;
  if (change === 'down')
    return <span className="font-semibold text-red">▼ 강등</span>;
  return <span className="font-semibold text-gray-600">- 유지</span>;
}

function StatusMark({ status }: { status: TierHistoryStatus }) {
  const color = status === 'applied' ? '#15803D' : '#C2410C';
  return (
    <span
      className="inline-flex items-center gap-1.5 whitespace-nowrap font-semibold"
      style={{ color }}
    >
      <span
        className="h-2 w-2 rounded-full"
        style={{ backgroundColor: color }}
      />
      {STATUS_LABEL[status]}
    </span>
  );
}

/** 현재 페이지 주변 번호 최대 5개 */
const pageNumbers = (page: number, totalPages: number) => {
  const start = Math.max(1, Math.min(page - 2, totalPages - 4));
  return Array.from({ length: Math.min(5, totalPages) }, (_, i) => start + i);
};

const selectClass =
  'h-10 rounded-md border border-gray-200 bg-gray-50 px-3 text-sm font-bold text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue';

export function MemberTierHistoryCard({ rows, baseDate, period }: Props) {
  const [tier, setTier] = useState<TierCode | 'all'>('all');
  const [status, setStatus] = useState<TierHistoryStatus | 'all'>('all');
  const [change, setChange] = useState<TierChange | 'all'>('all');
  const [q, setQ] = useState('');
  const [pageSize, setPageSize] = useState<number>(20);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const summary = useMemo(
    () => ({
      total: rows.length,
      up: rows.filter((r) => r.change === 'up').length,
      keep: rows.filter((r) => r.change === 'keep').length,
      down: rows.filter((r) => r.change === 'down').length,
    }),
    [rows],
  );

  const filtered = useMemo(() => {
    const keyword = q.trim();
    return rows.filter(
      (r) =>
        (tier === 'all' || r.currentTier === tier) &&
        (status === 'all' || r.status === status) &&
        (change === 'all' || r.change === change) &&
        (!keyword || r.name.includes(keyword) || r.userIdx.includes(keyword)),
    );
  }, [rows, tier, status, change, q]);

  // 조건이 바뀌면 첫 페이지로, 선택도 비움
  useEffect(() => {
    setPage(1);
    setSelected(new Set());
  }, [tier, status, change, q, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize);
  const allChecked =
    pageRows.length > 0 && pageRows.every((r) => selected.has(r.id));

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggleAll = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      pageRows.forEach((r) =>
        allChecked ? next.delete(r.id) : next.add(r.id),
      );
      return next;
    });

  // 선택한 회원이 있으면 그 회원만, 없으면 지금 조건에 맞는 전체
  const download = () => {
    const target = selected.size
      ? filtered.filter((r) => selected.has(r.id))
      : filtered;
    downloadTierHistoryCsv(target, `회원등급_${period}.csv`);
  };

  return (
    <section className="rounded-lg border border-gray-100 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-end justify-between">
        <div>
          <h2 className="text-md font-bold text-gray-800">회원 등급 조회</h2>
          <p className="mt-0.5 text-tiny text-gray-400">
            기준일({baseDate})까지 가입한 회원 기준이에요
          </p>
          <p className="mt-1 text-sm text-gray-500">
            총 회원{' '}
            <b className="text-gray-900">{summary.total.toLocaleString()}</b> ·
            승급 <b className="text-blue">{summary.up.toLocaleString()}</b> ·
            유지{' '}
            <b className="text-gray-900">{summary.keep.toLocaleString()}</b> ·
            강등 <b className="text-red">{summary.down.toLocaleString()}</b>
          </p>
        </div>
        <button
          onClick={download}
          disabled={!filtered.length}
          className="h-10 rounded-md bg-gray-900 px-5 text-sm font-bold text-white hover:opacity-90 disabled:opacity-50"
        >
          {selected.size
            ? `선택 ${selected.size}명 엑셀 다운로드`
            : '엑셀 다운로드'}
        </button>
      </div>

      {/* 필터 */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select
          value={tier}
          onChange={(e) => setTier(e.target.value as TierCode | 'all')}
          className={selectClass}
        >
          <option value="all">전체 등급</option>
          {TIER_ORDER.map((t) => (
            <option key={t} value={t}>
              {TIER_META[t].label}
            </option>
          ))}
        </select>
        <select
          value={status}
          onChange={(e) =>
            setStatus(e.target.value as TierHistoryStatus | 'all')
          }
          className={selectClass}
        >
          <option value="all">전체 상태</option>
          <option value="applied">{STATUS_LABEL.applied}</option>
          <option value="pending">{STATUS_LABEL.pending}</option>
        </select>
        <div className="flex h-10 items-center gap-1 rounded-md bg-gray-100 p-1">
          {CHANGE_TABS.map((c) => (
            <button
              key={c}
              onClick={() => setChange(c)}
              className={`h-full rounded-sm px-4 text-sm font-bold transition-colors ${
                change === c
                  ? 'bg-white text-gray-800 shadow-sm'
                  : 'text-gray-400 hover:text-gray-600'
              }`}
            >
              {c === 'all' ? '전체' : CHANGE_LABEL[c]}
            </button>
          ))}
        </div>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="이름 또는 회원번호 검색"
          className="h-10 w-80 rounded-md border border-gray-200 bg-gray-50 px-4 text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-blue"
        />
      </div>

      {/* 목록 */}
      {/* 카드 높이를 줄이고 목록은 안에서 스크롤 (머리는 고정) */}
      <div className="max-h-[440px] overflow-auto">
        <table className="w-full min-w-[1100px] text-left text-base">
          <thead className="sticky top-0 z-10 bg-white shadow-[0_1px_0_0_#f3f4f6]">
            <tr className="text-base font-semibold text-gray-400">
              <th className="w-12 px-4 py-2.5">
                <Checkbox
                  checked={allChecked}
                  onChange={toggleAll}
                  disabled={!pageRows.length}
                  label="이 페이지 전체 선택"
                />
              </th>
              <th className="px-4 py-2.5">회원번호</th>
              <th className="px-4 py-2.5">이름</th>
              <th className="px-4 py-2.5">이전 등급</th>
              <th className="px-4 py-2.5">현재 등급</th>
              <th className="px-4 py-2.5">산정 기간</th>
              <th className="px-4 py-2.5">사유</th>
              <th className="px-4 py-2.5 text-right">누적 결제 금액</th>
              <th className="px-4 py-2.5 text-right">예매 횟수</th>
              <th className="px-4 py-2.5">변동</th>
              <th className="px-4 py-2.5">상태</th>
              <th className="px-4 py-2.5">변경 일시</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((r) => (
              <tr
                key={r.id}
                className="border-b border-gray-50 text-gray-700 hover:bg-gray-50"
              >
                <td className="px-4 py-3">
                  <Checkbox
                    checked={selected.has(r.id)}
                    onChange={() => toggle(r.id)}
                    label={`${r.userIdx} 선택`}
                  />
                </td>
                <td className="px-4 py-3 text-gray-500">{r.userIdx}</td>
                <td className="px-4 py-3 font-bold text-gray-900">{r.name}</td>
                <td className="px-4 py-3">
                  <TierLabel tier={r.prevTier} />
                </td>
                <td className="px-4 py-3">
                  <TierLabel tier={r.currentTier} />
                </td>
                <td className="px-4 py-3">{r.period}</td>
                <td className="px-4 py-3">{REASON_LABEL[r.reason]}</td>
                <td className="px-4 py-3 text-right">
                  {r.totalPaid.toLocaleString()}원
                </td>
                <td className="px-4 py-3 text-right">{r.rideCount}회</td>
                <td className="px-4 py-3">
                  <ChangeMark change={r.change} />
                </td>
                <td className="px-4 py-3">
                  <StatusMark status={r.status} />
                </td>
                <td className="px-4 py-3 text-gray-500">
                  {formatDateTime(r.changedAt)}
                </td>
              </tr>
            ))}
            {!pageRows.length && (
              <tr>
                <td
                  colSpan={12}
                  className="py-16 text-center text-sm text-gray-400"
                >
                  조건에 맞는 회원이 없어요.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* 페이지 */}
      <div className="mt-4 flex items-center justify-between">
        <label className="flex items-center gap-2 text-sm text-gray-500">
          한 페이지에
          <select
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            className={selectClass}
          >
            {PAGE_SIZES.map((s) => (
              <option key={s} value={s}>
                {s}명씩
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="h-8 w-8 rounded-sm text-sm text-gray-400 hover:bg-gray-100 disabled:opacity-30"
            aria-label="이전 페이지"
          >
            ‹
          </button>
          {pageNumbers(page, totalPages).map((n) => (
            <button
              key={n}
              onClick={() => setPage(n)}
              className={`h-8 w-8 rounded-sm text-sm font-semibold ${
                n === page
                  ? 'bg-lightBlue text-blue'
                  : 'text-gray-500 hover:bg-gray-100'
              }`}
            >
              {n}
            </button>
          ))}
          <button
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="h-8 w-8 rounded-sm text-sm text-gray-400 hover:bg-gray-100 disabled:opacity-30"
            aria-label="다음 페이지"
          >
            ›
          </button>
        </div>
      </div>
    </section>
  );
}
