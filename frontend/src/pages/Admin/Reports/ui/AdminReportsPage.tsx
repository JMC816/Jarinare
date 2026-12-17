import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import AdminLayout from '@/widgets/Admin/Layout/ui/AdminLayout';
import { useCurrentUser } from '@/features/Auth/hooks/useCurrentUser';
import { useUserSearchStore } from '@/features/Admin/Users/model/useUserSearchStore';
import { ReportDetailModal } from '@/widgets/Admin/Reports/ui/ReportDetailModal';
import { toBackendImageUrl } from '@/shared/api/backendClient';
import {
  useReportedTarget,
  useReportedTargets,
  useReportStats,
  useResolveReportedTarget,
} from '@/features/Admin/Reports/hooks/useAdminReports';
import type {
  ReportedTargetSort,
  ReportedTargetStatus,
  ReportedTargetStatusFilter,
  ReportPeriod,
  ReportReasonCode,
  ReportTargetKind,
} from '@/features/Admin/Reports/api/adminReportsApi';

// ── 상수 ─────────────────────────────────────────────────────────────────────

const REASON_CODES: ReportReasonCode[] = ['spam', 'abuse', 'obscene', 'etc'];

const REASON_LABEL: Record<string, string> = {
  spam: '스팸·홍보',
  abuse: '욕설·비방',
  obscene: '음란물',
  etc: '기타',
};

const BOARD_TYPE_LABEL: Record<string, string> = {
  notice: '공지',
  event: '이벤트',
  free: '자유게시판',
  review: '여행 후기',
};

// ── 포맷 ─────────────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, '0');

const formatDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
};

const formatDateTime = (iso: string) => {
  const d = new Date(iso);
  return `${formatDate(iso)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const formatRelative = (iso: string) => {
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (diffMin < 1) return '방금 전';
  if (diffMin < 60) return `${diffMin}분 전`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}시간 전`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay}일 전`;
  return formatDate(iso);
};

const boardLabel = (type: string | null) =>
  type ? (BOARD_TYPE_LABEL[type] ?? type) : '-';

// ── 서브컴포넌트 ─────────────────────────────────────────────────────────────

function StatusDot({ status }: { status: ReportedTargetStatus }) {
  if (status === 'hidden')
    return (
      <span className="flex items-center gap-1 whitespace-nowrap text-sm font-semibold text-orange-400">
        <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-orange-400" />
        숨김
      </span>
    );
  if (status === 'resolved')
    return (
      <span className="flex items-center gap-1 whitespace-nowrap text-sm font-semibold text-gray-400">
        <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-gray-400" />
        처리완료
      </span>
    );
  return (
    <span className="flex items-center gap-1 whitespace-nowrap text-sm font-semibold text-red">
      <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-red" />
      미처리
    </span>
  );
}

function Pagination({
  page,
  totalPages,
  onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (p: number) => void;
}) {
  if (totalPages <= 1) return null;
  const pages: number[] = [];
  for (let i = Math.max(1, page - 2); i <= Math.min(totalPages, page + 2); i++)
    pages.push(i);
  return (
    <div className="flex items-center justify-center gap-1 py-3">
      <button
        onClick={() => onChange(page - 1)}
        disabled={page === 1}
        className="flex h-8 w-8 items-center justify-center rounded-sm text-gray-400 hover:bg-gray-100 disabled:opacity-30"
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polyline points="15 18 9 12 15 6" />
        </svg>
      </button>
      {pages.map((p) => (
        <button
          key={p}
          onClick={() => onChange(p)}
          className={`flex h-8 w-8 items-center justify-center rounded-sm text-sm font-semibold transition-colors ${
            p === page
              ? 'bg-blue/15 text-blue'
              : 'text-gray-500 hover:bg-gray-100'
          }`}
        >
          {p}
        </button>
      ))}
      <button
        onClick={() => onChange(page + 1)}
        disabled={page === totalPages}
        className="flex h-8 w-8 items-center justify-center rounded-sm text-gray-400 hover:bg-gray-100 disabled:opacity-30"
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polyline points="9 18 15 12 9 6" />
        </svg>
      </button>
    </div>
  );
}

function Select({
  value,
  onChange,
  options,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node))
        setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);
  const selected = options.find((o) => o.value === value);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-1.5 ${className}`}
      >
        <span>{selected?.label}</span>
        <svg
          width="11"
          height="11"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`transition-transform ${open ? 'rotate-180' : ''}`}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 min-w-full overflow-hidden rounded-md border border-gray-100 bg-white shadow-lg">
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                onChange(opt.value);
                setOpen(false);
              }}
              className={`flex w-full items-center whitespace-nowrap px-3 py-2 text-left text-base font-semibold transition-colors hover:bg-gray-50 ${
                opt.value === value ? 'bg-blue/5 text-blue' : 'text-gray-700'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── 메인 페이지 ───────────────────────────────────────────────────────────────

type ReasonFilter = 'all' | ReportReasonCode;

const AdminReportsPage = () => {
  const navigate = useNavigate();
  const { user } = useCurrentUser();
  const hasPermission = (p: string) => (user?.permissions ?? []).includes(p);
  const canResolve = hasPermission('report:resolve');
  const setSelectedUserIdx = useUserSearchStore((s) => s.setSelectedIdx);

  const [kind, setKind] = useState<ReportTargetKind>('post');
  const label = kind === 'post' ? '게시글' : '댓글';
  const [period, setPeriod] = useState<ReportPeriod>('today');
  const [statusFilter, setStatusFilter] =
    useState<ReportedTargetStatusFilter>('pending');
  const [reasonFilter, setReasonFilter] = useState<ReasonFilter>('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<ReportedTargetSort>('report');
  const [listPerPage, setListPerPage] = useState('20');
  const [listPage, setListPage] = useState(1);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [reportPage, setReportPage] = useState(1);
  // 신고 내역 상세 팝업 — 클릭한 신고 id
  const [openReportId, setOpenReportId] = useState<string | null>(null);
  const [reportsPerPage, setReportsPerPage] = useState(5);
  const [confirmKind, setConfirmKind] = useState<'hide' | 'reject' | null>(
    null,
  );

  const { data: stats } = useReportStats(kind, period);
  const {
    data: list,
    isLoading: listLoading,
    isError: listError,
  } = useReportedTargets(kind, {
    status: statusFilter,
    reasonCode: reasonFilter === 'all' ? undefined : reasonFilter,
    q: search || undefined,
    sort,
    page: listPage,
    limit: Number(listPerPage),
  });
  const targets = list?.data ?? [];

  // 선택한 대상이 목록에 없으면 첫 번째 대상 선택
  useEffect(() => {
    if (!list) return;
    if (
      !selectedTargetId ||
      !list.data.some((p) => p.targetId === selectedTargetId)
    ) {
      setSelectedTargetId(list.data[0]?.targetId ?? null);
      setReportPage(1);
    }
  }, [list, selectedTargetId]);

  const { data: detail, isLoading: detailLoading } = useReportedTarget(
    kind,
    selectedTargetId,
    reportPage,
    reportsPerPage,
  );
  const { hide, reject, isPending, errorMessage } = useResolveReportedTarget();

  // 다른 대상을 고르면 확인 단계·이전 처리 오류 초기화
  const resetHide = hide.reset;
  const resetReject = reject.reset;
  useEffect(() => {
    setConfirmKind(null);
    resetHide();
    resetReject();
  }, [selectedTargetId, resetHide, resetReject]);

  // ── 신고 내역 팝업 ──
  // 화면에 보이는 대상 기준 — 다른 대상 데이터가 남아 있으면 사용하지 않음
  const visibleDetail =
    detail && detail.kind === kind && detail.targetId === selectedTargetId
      ? detail
      : null;
  const openReport =
    visibleDetail?.reports.data.find((r) => r.id === openReportId) ?? null;
  // 다른 대상을 고르면 팝업 닫기
  useEffect(() => {
    setOpenReportId(null);
  }, [selectedTargetId, kind]);

  // 처리 후 마지막 페이지가 비면 이전 페이지로
  useEffect(() => {
    if (list && list.totalPages > 0 && listPage > list.totalPages) {
      setListPage(list.totalPages);
    }
  }, [list, listPage]);

  const resetListPage = () => setListPage(1);

  // 게시글 ↔ 댓글 전환 시 검색·페이지·선택 초기화
  const changeKind = (next: ReportTargetKind) => {
    if (next === kind) return;
    setKind(next);
    setSearchInput('');
    setSearch('');
    setListPage(1);
    setSelectedTargetId(null);
    setReportPage(1);
  };
  const applySearch = () => {
    setSearch(searchInput.trim());
    resetListPage();
  };

  const handleResolve = async (decision: 'hide' | 'reject') => {
    // 화면에 보이는 대상 기준으로 처리
    if (!detail || detail.kind !== kind || detail.targetId !== selectedTargetId)
      return;
    const mutation = decision === 'hide' ? hide : reject;
    try {
      await mutation.mutateAsync({
        kind: detail.kind,
        targetId: detail.targetId,
      });
      setConfirmKind(null);
    } catch {
      // 오류 문구는 errorMessage 로 표시
    }
  };

  const goToUser = (idx: string) => {
    setSelectedUserIdx(idx);
    navigate('/admin/users');
  };

  const reasonBars = REASON_CODES.map((code) => ({
    code,
    label: REASON_LABEL[code],
    count: stats?.reasons.find((r) => r.code === code)?.count ?? 0,
  }));
  const reasonMax = Math.max(1, ...reasonBars.map((r) => r.count));
  const reasonTop = Math.max(...reasonBars.map((r) => r.count));
  const n = (v: number | undefined | null) =>
    v === undefined || v === null ? '-' : v;

  const canAct =
    canResolve &&
    !!detail &&
    detail.kind === kind &&
    detail.targetId === selectedTargetId &&
    detail.pendingCount > 0 &&
    !isPending;

  return (
    <AdminLayout>
      <div className="flex h-full flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto p-6">
          {/* ── 헤더 ── */}
          <div className="mb-6">
            <h1 className="text-xl font-black text-gray-900">신고 관리</h1>
            <p className="mt-0.5 text-sm text-gray-400">
              신고는 {label} 단위로 묶어서 보여요. 한 {label}에 들어온 신고를 한
              번에 처리해요.
            </p>
            {/* 대상 탭 */}
            <div className="mt-4 flex gap-1 border-b border-gray-200">
              {(['post', 'comment'] as ReportTargetKind[]).map((k) => (
                <button
                  key={k}
                  onClick={() => changeKind(k)}
                  className={`-mb-px border-b-2 px-4 py-2 text-base font-bold transition-colors ${
                    kind === k
                      ? 'border-gray-900 text-gray-900'
                      : 'border-transparent text-gray-400 hover:text-gray-600'
                  }`}
                >
                  {k === 'post' ? '게시글' : '댓글'}
                </button>
              ))}
            </div>
          </div>

          {/* ── 현황 ── */}
          <div className="mb-5">
            <div className="mb-3 flex items-center justify-between">
              <span className="font-bold text-gray-800">현황</span>
              {/* 기간 토글 — 회색 컨테이너, 선택 = 흰색 */}
              <div className="flex gap-0.5 rounded-md bg-gray-200 p-1">
                {(['today', 'week', 'month'] as ReportPeriod[]).map((p) => (
                  <button
                    key={p}
                    onClick={() => setPeriod(p)}
                    className={`rounded-sm px-4 py-1.5 text-sm font-semibold transition-all ${
                      period === p
                        ? 'bg-white text-gray-900 shadow-sm'
                        : 'text-gray-500 hover:text-gray-700'
                    }`}
                  >
                    {p === 'today'
                      ? '오늘'
                      : p === 'week'
                        ? '이번 주'
                        : '이번 달'}
                  </button>
                ))}
              </div>
            </div>

            {/* 6-col 그리드, 마지막 카드 col-span-2 */}
            <div className="grid grid-cols-6 gap-3">
              <div className="col-span-1 rounded-lg border border-gray-100 bg-white p-4 shadow-sm">
                <p className="mb-1 text-tiny font-semibold text-gray-400">
                  미처리 {label}
                </p>
                <p className="text-3xl font-black text-red">
                  {n(stats?.pendingTargets)}
                  <span className="text-3xl">건</span>
                </p>
                <p className="mt-1.5 text-xs text-gray-400">
                  기간과 상관없이 지금 남은 수
                </p>
              </div>
              <div className="col-span-1 rounded-lg border border-gray-100 bg-white p-4 shadow-sm">
                <p className="mb-1 text-tiny font-semibold text-gray-400">
                  접수된 신고
                </p>
                <p className="text-3xl font-black text-gray-800">
                  {n(stats?.receivedReports)}
                  <span className="text-3xl">건</span>
                </p>
                <p className="mt-1.5 text-xs text-gray-400">
                  {label} {n(stats?.receivedTargets)}개
                </p>
              </div>
              <div className="col-span-1 rounded-lg border border-gray-100 bg-white p-4 shadow-sm">
                <p className="mb-1 text-tiny font-semibold text-gray-400">
                  처리 완료
                </p>
                <p className="text-3xl font-black text-blue">
                  {n(stats?.handledTargets)}
                  <span className="text-3xl">건</span>
                </p>
                <p className="mt-1.5 text-xs text-gray-400">
                  숨김 {n(stats?.hiddenTargets)} · 반려{' '}
                  {n(stats?.rejectedTargets)}
                </p>
              </div>
              <div className="col-span-1 rounded-lg border border-gray-100 bg-white p-4 shadow-sm">
                <p className="mb-1 text-tiny font-semibold text-gray-400">
                  하루 평균 처리
                </p>
                <p className="text-3xl font-black text-gray-800">
                  {stats ? stats.avgHandledPerDay : '-'}
                  <span className="text-3xl">건</span>
                </p>
                <p className="mt-1.5 text-xs text-gray-400">
                  {stats
                    ? `처리 ${stats.handledTargets}건 ÷ ${stats.elapsedDays}일`
                    : '처리 건수 ÷ 일수'}
                </p>
              </div>
              {/* 사유별 신고 — col-span-2 (더 넓게) */}
              <div className="col-span-2 rounded-lg border border-gray-100 bg-white p-4 shadow-sm">
                <p className="mb-3 text-tiny font-semibold text-gray-400">
                  사유별 신고
                </p>
                <div className="flex flex-col gap-2.5">
                  {reasonBars.map(({ code, label, count }) => {
                    const isTop = count > 0 && count === reasonTop;
                    return (
                      <div key={code} className="flex items-center gap-3">
                        <span className="w-16 shrink-0 text-tiny text-gray-600">
                          {label}
                        </span>
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100">
                          <div
                            className={`h-full rounded-full ${isTop ? 'bg-blue' : 'bg-lightBlueImpossible'}`}
                            style={{ width: `${(count / reasonMax) * 100}%` }}
                          />
                        </div>
                        <span className="w-10 text-right text-tiny font-semibold text-gray-500">
                          {count}건
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* ── 검색 카드 ── */}
          <div className="mb-4 rounded-xl border border-gray-100 bg-white px-4 py-3.5 shadow-sm">
            <div className="flex items-center gap-3">
              {/* 검색 입력 + 사유 드롭다운 묶음 (gap 좁게) */}
              <div className="flex items-center gap-1.5">
                <div className="flex w-80 overflow-hidden rounded-md border border-gray-200 bg-gray-50">
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') applySearch();
                    }}
                    placeholder={
                      kind === 'post'
                        ? '게시글 제목 또는 작성자 idx로 검색'
                        : '댓글 내용 또는 작성자 idx로 검색'
                    }
                    className="flex-1 bg-transparent px-5 py-2 text-base text-gray-800 outline-none placeholder:text-gray-400"
                  />
                </div>
                {/* 사유 드롭다운 */}
                <Select
                  value={reasonFilter}
                  onChange={(v) => {
                    setReasonFilter(v as ReasonFilter);
                    resetListPage();
                  }}
                  options={[
                    { value: 'all', label: '사유 전체' },
                    ...REASON_CODES.map((code) => ({
                      value: code,
                      label: REASON_LABEL[code],
                    })),
                  ]}
                  className="rounded-md border border-gray-200 bg-gray-50 px-4 py-2 text-base font-semibold text-gray-700"
                />
              </div>
              {/* 검색 버튼 */}
              <button
                onClick={applySearch}
                className="rounded-md bg-blue px-5 py-2 text-base font-bold text-white transition-opacity hover:opacity-90"
              >
                검색
              </button>

              {/* 상태 필터 — 분리된 버튼 + "상태" 소제목 */}
              <div className="ml-auto flex items-center gap-2">
                <span className="text-tiny font-semibold text-gray-500">
                  상태
                </span>
                {(
                  ['pending', 'resolved', 'all'] as ReportedTargetStatusFilter[]
                ).map((s) => (
                  <button
                    key={s}
                    onClick={() => {
                      setStatusFilter(s);
                      resetListPage();
                    }}
                    className={`rounded-full border px-4 py-2 text-tiny font-semibold transition-colors ${
                      statusFilter === s
                        ? 'border-gray-900 bg-gray-900 text-white'
                        : 'border-gray-100 bg-gray-100 text-gray-500 hover:bg-gray-200'
                    }`}
                  >
                    {s === 'pending'
                      ? '미처리'
                      : s === 'resolved'
                        ? '처리 완료'
                        : '전체'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* ── 2패널 ── */}
          <div className="flex gap-4" style={{ minHeight: '600px' }}>
            {/* ── 왼쪽: 목록 ── */}
            <div className="flex w-[520px] shrink-0 flex-col overflow-hidden rounded-lg border border-gray-100 bg-white shadow-sm">
              {/* 목록 헤더 */}
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-md font-bold text-gray-800">
                  신고된 {label}{' '}
                  <span className="text-blue">{list?.total ?? 0}개</span>
                </span>
                <div className="flex items-center gap-1.5">
                  {/* 정렬 아이콘 — ArrowUpDown (lucide) */}
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="shrink-0 text-gray-500"
                  >
                    <path d="M8 20V4" />
                    <path d="M4 8l4-4 4 4" />
                    <path d="M16 4v16" />
                    <path d="M20 16l-4 4-4-4" />
                  </svg>
                  {/* 정렬 셀렉트 */}
                  <Select
                    value={sort}
                    onChange={(v) => {
                      setSort(v as ReportedTargetSort);
                      resetListPage();
                    }}
                    options={[
                      { value: 'report', label: '신고 많은 순' },
                      { value: 'latest', label: '최신 신고 순' },
                    ]}
                    className="rounded-md border border-gray-200 bg-gray-50 px-3 py-1.5 text-base font-semibold text-gray-700"
                  />
                  <Select
                    value={listPerPage}
                    onChange={(v) => {
                      setListPerPage(v);
                      resetListPage();
                    }}
                    options={[
                      { value: '20', label: '20개씩' },
                      { value: '10', label: '10개씩' },
                      { value: '50', label: '50개씩' },
                    ]}
                    className="rounded-md border border-gray-200 bg-gray-50 px-3 py-1.5 text-base font-semibold text-gray-700"
                  />
                </div>
              </div>

              {/* 목록 아이템 */}
              <div className="flex-1 overflow-auto">
                {listLoading ? (
                  <p className="py-10 text-center text-sm text-gray-400">
                    불러오는 중...
                  </p>
                ) : listError ? (
                  <p className="py-10 text-center text-sm text-red">
                    목록을 불러오지 못했습니다.
                  </p>
                ) : targets.length === 0 ? (
                  <p className="py-10 text-center text-sm text-gray-400">
                    신고된 {label}이 없습니다.
                  </p>
                ) : (
                  targets.map((post) => {
                    const isSelected = selectedTargetId === post.targetId;
                    const top = post.reasons[0];
                    const reasonSummary = top
                      ? `${REASON_LABEL[top.code] ?? top.code}${post.reasons.length > 1 ? ` 외 ${post.reasons.length - 1}` : ''}`
                      : '';

                    return (
                      <button
                        key={post.targetId}
                        onClick={() => {
                          setSelectedTargetId(post.targetId);
                          setReportPage(1);
                        }}
                        className="w-full px-2 py-1.5 text-left"
                      >
                        <div
                          className={`flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors ${
                            isSelected ? 'bg-blue/10' : 'hover:bg-gray-50'
                          }`}
                        >
                          {/* 신고 수 뱃지 — 정사각형, 연한 빨간 배경, 덜 둥글게 */}
                          <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-md bg-lightImpossible">
                            <span className="text-base font-black leading-none text-red">
                              {post.reportCount}
                            </span>
                            <span className="mt-0.5 text-[9px] leading-tight text-red">
                              신고
                            </span>
                          </div>
                          {/* 내용 */}
                          <div className="min-w-0 flex-1">
                            <p
                              className={`truncate text-base font-semibold ${post.isDeleted ? 'text-gray-400' : 'text-gray-800'}`}
                            >
                              {post.isDeleted
                                ? `(삭제된 ${label})`
                                : post.title}
                            </p>
                            <p className="mt-0.5 truncate text-sm text-gray-400">
                              {reasonSummary} · [{boardLabel(post.boardType)}]
                              {kind === 'comment' && post.boardTitle
                                ? ` ${post.boardTitle}`
                                : ''}{' '}
                              · {formatRelative(post.latestReportAt)}
                            </p>
                          </div>
                          {/* 미처리 상태 — 점 + 텍스트 빨간색 */}
                          <StatusDot status={post.status} />
                        </div>
                      </button>
                    );
                  })
                )}
                <Pagination
                  page={listPage}
                  totalPages={list?.totalPages ?? 0}
                  onChange={setListPage}
                />
              </div>
            </div>

            {/* ── 오른쪽: 상세 + 신고내역 (별도 카드) ── */}
            <div className="flex flex-1 flex-col gap-4 overflow-y-auto">
              {!selectedTargetId ? (
                <div className="flex flex-1 items-center justify-center rounded-lg border border-gray-100 bg-white text-sm text-gray-400 shadow-sm">
                  왼쪽 목록에서 {label}을 선택하세요.
                </div>
              ) : !detail ? (
                <div className="flex flex-1 items-center justify-center rounded-lg border border-gray-100 bg-white text-sm text-gray-400 shadow-sm">
                  {detailLoading
                    ? '불러오는 중...'
                    : `${label} 정보를 불러오지 못했습니다.`}
                </div>
              ) : (
                <>
                  {/* 대상 상세 카드 */}
                  <div className="rounded-lg border border-gray-100 bg-white p-5 shadow-sm">
                    {/* 상태 헤더 */}
                    <div className="mb-2 flex items-center gap-2">
                      <StatusDot status={detail.status} />
                      <span className="text-sm text-gray-400">·</span>
                      <span className="text-sm text-gray-500">
                        신고 {detail.reportCount}건
                      </span>
                      {detail.pendingCount > 0 &&
                        detail.pendingCount !== detail.reportCount && (
                          <span className="text-sm text-gray-500">
                            (미처리 {detail.pendingCount})
                          </span>
                        )}
                      <span className="text-sm text-gray-400">·</span>
                      <span className="text-sm text-gray-500">
                        {detail.isDeleted
                          ? `삭제된 ${label}`
                          : (detail.post?.isHidden ?? detail.comment?.isHidden)
                            ? `${label} 숨김`
                            : `${label} 노출 중`}
                      </span>
                    </div>

                    {detail.post ? (
                      <>
                        {/* 게시글 제목 */}
                        <h2 className="mb-1 text-xl font-semibold text-gray-900">
                          {detail.post.title}
                        </h2>
                        <p className="mb-4 text-tiny text-gray-400">
                          [{boardLabel(detail.post.boardType)}] · 작성{' '}
                          {formatDate(detail.post.createdAt)} · 조회{' '}
                          {detail.post.viewCount.toLocaleString()} · 댓글{' '}
                          {detail.post.commentCount}
                        </p>

                        {/* 본문 미리보기 */}
                        <div className="mb-4 whitespace-pre-line rounded-lg bg-gray-50 p-4 text-base leading-relaxed text-gray-700">
                          {detail.post.content}
                          {detail.post.imageUrl && (
                            <img
                              src={
                                toBackendImageUrl(detail.post.imageUrl) ??
                                undefined
                              }
                              alt="첨부 이미지"
                              className="mt-3 h-24 w-24 rounded-md object-cover"
                            />
                          )}
                        </div>
                      </>
                    ) : detail.comment ? (
                      <>
                        {/* 원글 정보 */}
                        <p className="mb-1 text-tiny text-gray-400">
                          [{boardLabel(detail.comment.board.type)}] 원글
                          {detail.comment.board.isHidden ? ' (숨김)' : ''}
                        </p>
                        <h2 className="mb-1 text-xl font-semibold text-gray-900">
                          {detail.comment.board.title}
                        </h2>
                        <p className="mb-4 text-tiny text-gray-400">
                          {detail.comment.isReply ? '답글' : '댓글'} 작성{' '}
                          {formatDateTime(detail.comment.createdAt)} · 좋아요{' '}
                          {detail.comment.likeCount}
                        </p>

                        {/* 댓글 내용 */}
                        <div className="mb-4 whitespace-pre-line rounded-lg bg-gray-50 p-4 text-base leading-relaxed text-gray-700">
                          {detail.comment.content}
                        </div>
                      </>
                    ) : (
                      <p className="mb-4 rounded-lg bg-gray-50 p-4 text-sm text-gray-400">
                        {label}이 삭제되어 내용을 볼 수 없습니다. ({label} 번호{' '}
                        {detail.targetId})
                      </p>
                    )}

                    {/* 작성자 정보 */}
                    {detail.author && (
                      <div className="mb-4 flex items-center justify-between rounded-lg border border-gray-100 p-3">
                        <div className="flex items-center gap-3">
                          <div className="h-9 w-9 shrink-0 rounded-full bg-gray-200" />
                          <div>
                            <p className="text-base font-semibold text-gray-800">
                              작성자 {detail.author.name}{' '}
                              <span className="font-normal text-gray-400">
                                · [{detail.author.idx}]
                              </span>
                            </p>
                            <p className="mt-0.5 text-tiny text-gray-400">
                              이 회원이 받은 신고 누적{' '}
                              {detail.author.reportCount}건 · 정지 이력{' '}
                              {detail.author.suspendCount}회
                            </p>
                          </div>
                        </div>
                        {hasPermission('user:read') && (
                          <button
                            onClick={() => goToUser(detail.author!.idx)}
                            className="rounded-sm bg-gray-100 px-3 py-1.5 text-base font-semibold text-gray-500 transition-colors hover:bg-gray-200"
                          >
                            회원 관리에서 보기
                          </button>
                        )}
                      </div>
                    )}

                    {/* 처리 버튼 */}
                    {canResolve &&
                      (confirmKind ? (
                        <div className="flex items-center gap-3 rounded-md bg-gray-50 px-4 py-3">
                          <p className="flex-1 text-base font-semibold text-gray-700">
                            {confirmKind === 'hide'
                              ? `${label}을 숨기고 미처리 신고 ${detail.pendingCount}건을 처리 완료할까요?`
                              : `미처리 신고 ${detail.pendingCount}건을 반려할까요?`}
                          </p>
                          <button
                            onClick={() => setConfirmKind(null)}
                            disabled={isPending}
                            className="rounded-md bg-gray-200 px-4 py-2 text-sm font-bold text-gray-600 hover:bg-gray-300 disabled:opacity-50"
                          >
                            취소
                          </button>
                          <button
                            onClick={() => handleResolve(confirmKind)}
                            disabled={isPending}
                            className={`rounded-md px-4 py-2 text-sm font-bold text-white hover:opacity-90 disabled:opacity-50 ${
                              confirmKind === 'hide' ? 'bg-red' : 'bg-gray-700'
                            }`}
                          >
                            {isPending ? '처리 중...' : '확인'}
                          </button>
                        </div>
                      ) : (
                        <div className="flex gap-3">
                          <button
                            onClick={() => setConfirmKind('hide')}
                            disabled={!canAct || detail.isDeleted}
                            className="flex-[3] rounded-md bg-red py-3 text-base font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
                          >
                            {label} 숨기기
                          </button>
                          <button
                            onClick={() => setConfirmKind('reject')}
                            disabled={!canAct}
                            className="flex-[2] rounded-md bg-gray-100 py-3 text-base font-bold text-gray-500 transition-colors hover:bg-gray-200 disabled:opacity-40"
                          >
                            반려 (문제 없음)
                          </button>
                        </div>
                      ))}
                    {detail.pendingCount === 0 && (
                      <p className="mt-2 text-sm text-gray-400">
                        처리할 신고가 없습니다.
                      </p>
                    )}
                    {errorMessage && (
                      <p className="mt-2 text-sm text-red">{errorMessage}</p>
                    )}
                  </div>

                  {/* 신고내역 카드 (분리) */}
                  <div className="rounded-lg border border-gray-100 bg-white p-4 shadow-sm">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="font-bold text-gray-800">
                        신고 내역{' '}
                        <span className="text-blue">
                          {detail.reportCount}건
                        </span>
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-sm text-gray-400">
                          신고한 회원은 가려서 보여요
                        </span>
                        <Select
                          value={String(reportsPerPage)}
                          onChange={(v) => {
                            setReportsPerPage(Number(v));
                            setReportPage(1);
                          }}
                          options={[
                            { value: '5', label: '5개씩' },
                            { value: '10', label: '10개씩' },
                            { value: '20', label: '20개씩' },
                          ]}
                          className="rounded-sm border border-gray-200 bg-gray-50 px-3 py-1.5 text-base font-semibold text-gray-700"
                        />
                      </div>
                    </div>

                    {/* 사유 태그 */}
                    <div className="mb-4 flex gap-2">
                      {detail.reasons.map((r) => (
                        <span
                          key={r.code}
                          className="inline-flex items-center rounded-sm bg-gray-100 px-3 py-1 text-tiny font-semibold text-gray-500"
                        >
                          {REASON_LABEL[r.code] ?? r.code} {r.count}
                        </span>
                      ))}
                    </div>

                    {/* 신고 목록 */}
                    {detail.reports.data.length > 0 ? (
                      <div className="flex flex-col gap-1">
                        {detail.reports.data.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => setOpenReportId(r.id)}
                            title="클릭하면 상세 내용을 볼 수 있습니다"
                            className="-mx-2 rounded-md border-b border-gray-50 px-2 py-1.5 text-left transition-colors last:border-b-0 hover:bg-gray-50"
                          >
                            <div className="flex items-start gap-3 text-base">
                              {/* 사유명 — 고정 폭 */}
                              <span className="flex shrink-0 items-center gap-1.5">
                                <span className="font-bold text-gray-700">
                                  {REASON_LABEL[r.reasonCode] ?? r.reasonCode}
                                </span>
                                {r.status === 'REJECTED' && (
                                  <span className="rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-500">
                                    반려
                                  </span>
                                )}
                              </span>
                              {/* 사유글 — 한 줄 말줄임, 전체 내용은 팝업에서 */}
                              <span className="min-w-0 flex-1 truncate text-gray-500">
                                {r.detail ?? ''}
                              </span>
                              <span className="shrink-0 text-gray-400">
                                {r.reporterName} · [{r.reporterIdx}] ·{' '}
                                {formatDateTime(r.createdAt)}
                              </span>
                            </div>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="py-4 text-center text-sm text-gray-400">
                        신고 상세 내역이 없습니다.
                      </p>
                    )}

                    <Pagination
                      page={reportPage}
                      totalPages={detail.reports.totalPages}
                      onChange={setReportPage}
                    />
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
      {openReport && (
        <ReportDetailModal
          report={{
            reasonLabel:
              REASON_LABEL[openReport.reasonCode] ?? openReport.reasonCode,
            detail: openReport.detail,
            status: openReport.status,
            reporterName: openReport.reporterName,
            reporterIdx: openReport.reporterIdx,
            createdAt: openReport.createdAt,
            handledAt: openReport.handledAt,
          }}
          author={visibleDetail?.author ?? null}
          onClose={() => setOpenReportId(null)}
        />
      )}
    </AdminLayout>
  );
};

export default AdminReportsPage;
