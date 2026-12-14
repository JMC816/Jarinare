import { useState, useRef, useEffect } from 'react';
import AdminLayout from '@/widgets/Admin/Layout/ui/AdminLayout';

// ── 타입 ─────────────────────────────────────────────────────────────────────

type PeriodFilter = 'today' | 'week' | 'month';
type StatusFilter = 'pending' | 'resolved' | 'all';
type ReasonFilter = 'all' | 'spam' | 'abuse' | 'fraud' | 'obscene' | 'etc';
type PostStatus = 'pending' | 'hidden' | 'resolved';

interface MockReport {
  id: string;
  reporterName: string;
  reporterIdx: string;
  reasonCode: string;
  detail: string | null;
  createdAt: string;
}

interface MockPost {
  id: string;
  title: string;
  boardName: string;
  createdAt: string;
  views: number;
  comments: number;
  authorName: string;
  authorIdx: string;
  authorReportCount: number;
  authorBanCount: number;
  content: string;
  reportCount: number;
  status: PostStatus;
  latestReportAt: string;
  reasons: { code: string; count: number }[];
  reports: MockReport[];
}

// ── 상수 ─────────────────────────────────────────────────────────────────────

const REASON_LABEL: Record<string, string> = {
  spam: '스팸·홍보',
  abuse: '욕설·비방',
  fraud: '사기·거래',
  obscene: '음란물',
  etc: '기타',
};

const MOCK_POSTS: MockPost[] = [
  {
    id: '1',
    title: '[게시글 제목]',
    boardName: '게시판',
    createdAt: '2024.01.15',
    views: 1230,
    comments: 45,
    authorName: '홍*동',
    authorIdx: 'idx_abc123',
    authorReportCount: 15,
    authorBanCount: 2,
    content:
      '인기 노선 매진 좌석, 자동 예매 프로그램으로 잡아 드립니다.\n주말·명절 좌석도 성공률 높아요. 문의는 오픈채팅 [링크]로 주세요.',
    reportCount: 12,
    status: 'pending',
    latestReportAt: '5분 전',
    reasons: [
      { code: 'spam', count: 9 },
      { code: 'etc', count: 3 },
    ],
    reports: [
      { id: 'r1', reporterName: '김*수', reporterIdx: 'idx_001', reasonCode: 'spam', detail: '같은 홍보 글을 여러 게시판에 반복해서 올림', createdAt: '2024.01.15 14:23' },
      { id: 'r2', reporterName: '김*수', reporterIdx: 'idx_002', reasonCode: 'spam', detail: '같은 홍보 글을 여러 게시판에 반복해서 올림', createdAt: '2024.01.15 14:20' },
      { id: 'r3', reporterName: '김*수', reporterIdx: 'idx_003', reasonCode: 'etc', detail: '신고자가 적은 내용', createdAt: '2024.01.15 14:10' },
      { id: 'r4', reporterName: '김*수', reporterIdx: 'idx_004', reasonCode: 'etc', detail: '신고자가 적은 내용', createdAt: '2024.01.15 14:05' },
    ],
  },
  {
    id: '2', title: '[게시글 제목]', boardName: '게시판', createdAt: '2024.01.14', views: 890, comments: 23,
    authorName: '이*민', authorIdx: 'idx_def456', authorReportCount: 3, authorBanCount: 0,
    content: '게시글 내용 미리보기...', reportCount: 7, status: 'pending', latestReportAt: '1시간 전',
    reasons: [{ code: 'abuse', count: 6 }, { code: 'etc', count: 1 }], reports: [],
  },
  {
    id: '3', title: '[게시글 제목]', boardName: '게시판', createdAt: '2024.01.14', views: 456, comments: 12,
    authorName: '박*준', authorIdx: 'idx_ghi789', authorReportCount: 7, authorBanCount: 1,
    content: '게시글 내용 미리보기...', reportCount: 5, status: 'pending', latestReportAt: '3시간 전',
    reasons: [{ code: 'fraud', count: 5 }], reports: [],
  },
  {
    id: '4', title: '[게시글 제목]', boardName: '게시판', createdAt: '2024.01.13', views: 234, comments: 8,
    authorName: '최*희', authorIdx: 'idx_jkl012', authorReportCount: 2, authorBanCount: 0,
    content: '게시글 내용 미리보기...', reportCount: 4, status: 'pending', latestReportAt: '5시간 전',
    reasons: [{ code: 'abuse', count: 3 }, { code: 'etc', count: 1 }], reports: [],
  },
  {
    id: '5', title: '[게시글 제목]', boardName: '게시판', createdAt: '2024.01.13', views: 123, comments: 5,
    authorName: '정*수', authorIdx: 'idx_mno345', authorReportCount: 1, authorBanCount: 0,
    content: '게시글 내용 미리보기...', reportCount: 3, status: 'pending', latestReportAt: '8시간 전',
    reasons: [{ code: 'spam', count: 3 }], reports: [],
  },
];

// ── 서브컴포넌트 ─────────────────────────────────────────────────────────────

function StatusDot({ status }: { status: PostStatus }) {
  if (status === 'hidden') return (
    <span className="flex items-center gap-1 text-sm font-semibold whitespace-nowrap text-orange-400">
      <span className="inline-block w-1.5 h-1.5 rounded-full shrink-0 bg-orange-400" />
      숨김
    </span>
  );
  if (status === 'resolved') return (
    <span className="flex items-center gap-1 text-sm font-semibold whitespace-nowrap text-gray-400">
      <span className="inline-block w-1.5 h-1.5 rounded-full shrink-0 bg-gray-400" />
      처리완료
    </span>
  );
  return (
    <span className="flex items-center gap-1 text-sm font-semibold whitespace-nowrap text-red">
      <span className="inline-block w-1.5 h-1.5 rounded-full shrink-0 bg-red" />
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
  for (let i = Math.max(1, page - 2); i <= Math.min(totalPages, page + 2); i++) pages.push(i);
  return (
    <div className="flex items-center justify-center gap-1 py-3">
      <button
        onClick={() => onChange(page - 1)}
        disabled={page === 1}
        className="flex h-8 w-8 items-center justify-center rounded-sm text-gray-400 hover:bg-gray-100 disabled:opacity-30"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="15 18 9 12 15 6" />
        </svg>
      </button>
      {pages.map(p => (
        <button
          key={p}
          onClick={() => onChange(p)}
          className={`flex h-8 w-8 items-center justify-center rounded-sm text-sm font-semibold transition-colors ${
            p === page ? 'bg-blue/15 text-blue' : 'text-gray-500 hover:bg-gray-100'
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
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="9 18 15 12 9 6" />
        </svg>
      </button>
    </div>
  );
}

function Select({
  value, onChange, options, className,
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
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);
  const selected = options.find(o => o.value === value);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className={`flex items-center gap-1.5 ${className}`}
      >
        <span>{selected?.label}</span>
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform ${open ? 'rotate-180' : ''}`}>
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 min-w-full overflow-hidden rounded-md border border-gray-100 bg-white shadow-lg">
          {options.map(opt => (
            <button
              key={opt.value}
              type="button"
              onClick={() => { onChange(opt.value); setOpen(false); }}
              className={`flex w-full items-center px-3 py-2 text-left text-base font-semibold whitespace-nowrap transition-colors hover:bg-gray-50 ${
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

const AdminReportsPage = () => {
  const [period, setPeriod] = useState<PeriodFilter>('today');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [reasonFilter, setReasonFilter] = useState<ReasonFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedPostId, setSelectedPostId] = useState<string>(MOCK_POSTS[0].id);
  const [listPage, setListPage] = useState(1);
  const [reportPage, setReportPage] = useState(1);
  const [reportsPerPage, setReportsPerPage] = useState(5);
  const [sort, setSort] = useState('report');
  const [listPerPage, setListPerPage] = useState('20');

  const selectedPost = MOCK_POSTS.find(p => p.id === selectedPostId) ?? MOCK_POSTS[0];
  const totalReportPages = Math.ceil(selectedPost.reportCount / reportsPerPage);

  const reasonBars = [
    { label: '스팸·홍보', count: 9, max: 9 },
    { label: '욕설·비방', count: 7, max: 9 },
    { label: '사기·거래', count: 5, max: 9 },
    { label: '음란물',   count: 3, max: 9 },
    { label: '기타',     count: 2, max: 9 },
  ];

  return (
    <AdminLayout>
      <div className="flex h-full flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto p-6">

          {/* ── 헤더 ── */}
          <div className="mb-6">
            <h1 className="text-xl font-black text-gray-900">신고 관리</h1>
            <p className="mt-0.5 text-sm text-gray-400">
              신고는 게시글 단위로 묶어서 보여요. 한 게시글에 들어온 신고를 한 번에 처리해요.
            </p>
          </div>

          {/* ── 현황 ── */}
          <div className="mb-5">
            <div className="flex items-center justify-between mb-3">
              <span className="font-bold text-gray-800">현황</span>
              {/* 기간 토글 — 회색 컨테이너, 선택 = 흰색 */}
              <div className="flex rounded-md bg-gray-200 p-1 gap-0.5">
                {(['today', 'week', 'month'] as PeriodFilter[]).map(p => (
                  <button
                    key={p}
                    onClick={() => setPeriod(p)}
                    className={`px-4 py-1.5 rounded-sm text-sm font-semibold transition-all ${
                      period === p
                        ? 'bg-white text-gray-900 shadow-sm'
                        : 'text-gray-500 hover:text-gray-700'
                    }`}
                  >
                    {p === 'today' ? '오늘' : p === 'week' ? '이번 주' : '이번 달'}
                  </button>
                ))}
              </div>
            </div>

            {/* 6-col 그리드, 마지막 카드 col-span-2 */}
            <div className="grid grid-cols-6 gap-3">
              <div className="col-span-1 rounded-lg border border-gray-100 bg-white p-4 shadow-sm">
                <p className="text-tiny font-semibold text-gray-400 mb-1">미처리 게시글</p>
                <p className="text-3xl font-black text-red">[N]<span className="text-3xl">건</span></p>
                <p className="mt-1.5 text-xs text-gray-400">기간과 상관없이 지금 남은 수</p>
              </div>
              <div className="col-span-1 rounded-lg border border-gray-100 bg-white p-4 shadow-sm">
                <p className="text-tiny font-semibold text-gray-400 mb-1">접수된 신고</p>
                <p className="text-3xl font-black text-gray-800">[N]<span className="text-3xl">건</span></p>
                <p className="mt-1.5 text-xs text-gray-400">게시글 [N]개</p>
              </div>
              <div className="col-span-1 rounded-lg border border-gray-100 bg-white p-4 shadow-sm">
                <p className="text-tiny font-semibold text-gray-400 mb-1">처리 완료</p>
                <p className="text-3xl font-black text-blue">[N]<span className="text-3xl">건</span></p>
                <p className="mt-1.5 text-xs text-gray-400">숨김 [N] · 반려 [N]</p>
              </div>
              <div className="col-span-1 rounded-lg border border-gray-100 bg-white p-4 shadow-sm">
                <p className="text-tiny font-semibold text-gray-400 mb-1">평균 처리 시간</p>
                <p className="text-3xl font-black text-gray-800">[N]<span className="text-3xl">시간</span></p>
                <p className="mt-1.5 text-xs text-gray-400">첫 신고부터 처리까지</p>
              </div>
              {/* 사유별 신고 — col-span-2 (더 넓게) */}
              <div className="col-span-2 rounded-lg border border-gray-100 bg-white p-4 shadow-sm">
                <p className="text-tiny font-semibold text-gray-400 mb-3">사유별 신고</p>
                <div className="flex flex-col gap-2.5">
                  {reasonBars.map(({ label, count, max }) => {
                    const isTop = count === Math.max(...reasonBars.map(r => r.count));
                    return (
                    <div key={label} className="flex items-center gap-3">
                      <span className="w-16 shrink-0 text-tiny text-gray-600">{label}</span>
                      <div className="flex-1 h-2 rounded-full bg-gray-100 overflow-hidden">
                        <div className={`h-full rounded-full ${isTop ? 'bg-blue' : 'bg-lightBlueImpossible'}`} style={{ width: `${(count / max) * 100}%` }} />
                      </div>
                      <span className="text-tiny text-gray-500 font-semibold w-10 text-right">{count}건</span>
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
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="게시글 제목 또는 작성자 idx로 검색"
                    className="flex-1 px-5 py-2 text-base text-gray-800 bg-transparent outline-none placeholder:text-gray-400"
                  />
                </div>
                {/* 사유 드롭다운 */}
                <Select
                  value={reasonFilter}
                  onChange={v => setReasonFilter(v as ReasonFilter)}
                  options={[
                    { value: 'all', label: '사유 전체' },
                    { value: 'spam', label: '스팸·홍보' },
                    { value: 'abuse', label: '욕설·비방' },
                    { value: 'fraud', label: '사기·거래' },
                    { value: 'obscene', label: '음란물' },
                    { value: 'etc', label: '기타' },
                  ]}
                  className="rounded-md border border-gray-200 bg-gray-50 px-4 py-2 text-base font-semibold text-gray-700"
                />
              </div>
              {/* 검색 버튼 */}
              <button className="rounded-md bg-blue px-5 py-2 text-base font-bold text-white transition-opacity hover:opacity-90">
                검색
              </button>

              {/* 상태 필터 — 분리된 버튼 + "상태" 소제목 */}
              <div className="ml-auto flex items-center gap-2">
                <span className="text-tiny font-semibold text-gray-500">상태</span>
                {(['pending', 'resolved', 'all'] as StatusFilter[]).map(s => (
                  <button
                    key={s}
                    onClick={() => setStatusFilter(s)}
                    className={`rounded-full border px-4 py-2 text-tiny font-semibold transition-colors ${
                      statusFilter === s
                        ? 'border-gray-900 bg-gray-900 text-white'
                        : 'border-gray-100 bg-gray-100 text-gray-500 hover:bg-gray-200'
                    }`}
                  >
                    {s === 'pending' ? '미처리' : s === 'resolved' ? '처리 완료' : '전체'}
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
                  신고된 게시글 <span className="text-blue">{MOCK_POSTS.length}개</span>
                </span>
                <div className="flex items-center gap-1.5">
                  {/* 정렬 아이콘 — ArrowUpDown (lucide) */}
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-500 shrink-0">
                    <path d="M8 20V4" />
                    <path d="M4 8l4-4 4 4" />
                    <path d="M16 4v16" />
                    <path d="M20 16l-4 4-4-4" />
                  </svg>
                  {/* 정렬 셀렉트 */}
                  <Select
                    value={sort}
                    onChange={setSort}
                    options={[
                      { value: 'report', label: '신고 많은 순' },
                      { value: 'latest', label: '최신 신고 순' },
                    ]}
                    className="rounded-md border border-gray-200 bg-gray-50 px-3 py-1.5 text-base font-semibold text-gray-700"
                  />
                  <Select
                    value={listPerPage}
                    onChange={setListPerPage}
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
                {MOCK_POSTS.map(post => {
                  const isSelected = selectedPostId === post.id;
                  const reasonSummary = post.reasons
                    .map((r, idx) =>
                      idx === 0
                        ? `${REASON_LABEL[r.code] ?? r.code}${post.reasons.length > 1 ? ` 외 ${post.reasons.length - 1}` : ''}`
                        : null,
                    )
                    .filter(Boolean)
                    .join('');

                  return (
                    <button
                      key={post.id}
                      onClick={() => { setSelectedPostId(post.id); setReportPage(1); }}
                      className="w-full px-2 py-1.5 text-left"
                    >
                      <div className={`flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors ${
                        isSelected ? 'bg-blue/10' : 'hover:bg-gray-50'
                      }`}>
                        {/* 신고 수 뱃지 — 정사각형, 연한 빨간 배경, 덜 둥글게 */}
                        <div className="flex shrink-0 w-10 h-10 flex-col items-center justify-center rounded-md bg-lightImpossible">
                          <span className="text-base font-black leading-none text-red">{post.reportCount}</span>
                          <span className="text-[9px] leading-tight text-red mt-0.5">신고</span>
                        </div>
                        {/* 내용 */}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-base font-semibold text-gray-800">{post.title}</p>
                          <p className="mt-0.5 truncate text-sm text-gray-400">
                            {reasonSummary} · [{post.boardName}] · {post.latestReportAt}
                          </p>
                        </div>
                        {/* 미처리 상태 — 점 + 텍스트 빨간색 */}
                        <StatusDot status={post.status} />
                      </div>
                    </button>
                  );
                })}
                <Pagination page={listPage} totalPages={2} onChange={setListPage} />
              </div>
            </div>

            {/* ── 오른쪽: 상세 + 신고내역 (별도 카드) ── */}
            <div className="flex flex-1 flex-col gap-4 overflow-y-auto">

              {/* 게시글 상세 카드 */}
              <div className="rounded-lg border border-gray-100 bg-white p-5 shadow-sm">
                {/* 상태 헤더 */}
                <div className="mb-2 flex items-center gap-2">
                  <StatusDot status={selectedPost.status} />
                  <span className="text-sm text-gray-400">·</span>
                  <span className="text-sm text-gray-500">신고 {selectedPost.reportCount}건</span>
                  <span className="text-sm text-gray-400">·</span>
                  <span className="text-sm text-gray-500">게시글 노출 중</span>
                </div>

                {/* 게시글 제목 */}
                <h2 className="mb-1 text-xl font-semibold text-gray-900">{selectedPost.title}</h2>
                <p className="mb-4 text-tiny text-gray-400">
                  [{selectedPost.boardName}] · 작성 {selectedPost.createdAt} · 조회{' '}
                  {selectedPost.views.toLocaleString()} · 댓글 {selectedPost.comments}
                </p>

                {/* 본문 미리보기 */}
                <div className="mb-4 rounded-lg bg-gray-50 p-4 text-base leading-relaxed text-gray-700 whitespace-pre-line">
                  {selectedPost.content}
                  <p className="mt-2 text-xs text-gray-400">[첨부 이미지가 있으면 여기에 썸네일로]</p>
                </div>

                {/* 작성자 정보 */}
                <div className="mb-4 flex items-center justify-between rounded-lg border border-gray-100 p-3">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 rounded-full bg-gray-200 shrink-0" />
                    <div>
                      <p className="text-base font-semibold text-gray-800">
                        작성자 {selectedPost.authorName}{' '}
                        <span className="font-normal text-gray-400">· [{selectedPost.authorIdx}]</span>
                      </p>
                      <p className="mt-0.5 text-tiny text-gray-400">
                        이 회원이 받은 신고 누적 {selectedPost.authorReportCount}건 · 정지 이력{' '}
                        {selectedPost.authorBanCount}회
                      </p>
                    </div>
                  </div>
                  <button className="rounded-sm bg-gray-100 px-3 py-1.5 text-base font-semibold text-gray-500 transition-colors hover:bg-gray-200">
                    회원 관리에서 보기
                  </button>
                </div>

                {/* 처리 버튼 */}
                <div className="flex gap-3">
                  <button className="flex-[3] rounded-md bg-red py-3 text-base font-bold text-white transition-opacity hover:opacity-90">
                    게시글 숨기기
                  </button>
                  <button className="flex-[2] rounded-md bg-gray-100 py-3 text-base font-bold text-gray-500 transition-colors hover:bg-gray-200">
                    반려 (문제 없음)
                  </button>
                </div>
              </div>

              {/* 신고내역 카드 (분리) */}
              <div className="rounded-lg border border-gray-100 bg-white p-4 shadow-sm">
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-bold text-gray-800">
                    신고 내역 <span className="text-blue">{selectedPost.reportCount}건</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-gray-400">신고한 회원은 가려서 보여요</span>
                    <Select
                      value={String(reportsPerPage)}
                      onChange={v => { setReportsPerPage(Number(v)); setReportPage(1); }}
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
                  {selectedPost.reasons.map(r => (
                    <span
                      key={r.code}
                      className="inline-flex items-center rounded-sm bg-gray-100 px-3 py-1 text-tiny font-semibold text-gray-500"
                    >
                      {REASON_LABEL[r.code] ?? r.code} {r.count}
                    </span>
                  ))}
                </div>

                {/* 신고 목록 */}
                {selectedPost.reports.length > 0 ? (
                  <div className="flex flex-col gap-3">
                    {selectedPost.reports
                      .slice((reportPage - 1) * reportsPerPage, reportPage * reportsPerPage)
                      .map(r => (
                        <div key={r.id} className="border-b border-gray-50 pb-3 last:border-b-0 last:pb-0">
                          <p className="text-base">
                            <span className="font-bold text-gray-700">
                              {REASON_LABEL[r.reasonCode] ?? r.reasonCode}
                            </span>
                            <span className="ml-2 text-gray-400">
                              {r.reporterName} · [{r.reporterIdx}] · {r.createdAt}
                            </span>
                          </p>
                          {r.detail && (
                            <p className="mt-0.5 text-sm text-gray-500">{r.detail}</p>
                          )}
                        </div>
                      ))}
                  </div>
                ) : (
                  <p className="py-4 text-center text-sm text-gray-400">신고 상세 내역이 없습니다.</p>
                )}

                <Pagination page={reportPage} totalPages={totalReportPages} onChange={setReportPage} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
};

export default AdminReportsPage;
