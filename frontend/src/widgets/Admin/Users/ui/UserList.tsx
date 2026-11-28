/**
 * @role: widgets/ui — 회원 목록
 * @rule: 렌더링만 담당
 */
import { useState } from 'react';
import { useAdminUserList } from '@/features/Admin/Users/hooks/useAdminUserList';
import { useUserSearchStore } from '@/features/Admin/Users/model/useUserSearchStore';
import type { UserSortOrder } from '@/features/Admin/Users/types/userAdminType';

const STATUS_BADGE: Record<string, string> = {
  active: 'bg-green/10 text-green',
  suspended: 'bg-lightImpossible text-red',
};

const PROVIDER_LABEL: Record<string, string> = {
  email: '이메일',
  kakao: '카카오',
  google: '구글',
  github: '깃허브',
};

const STATUS_LABEL: Record<string, string> = {
  active: '정상',
  suspended: '정지',
};

const SORT_OPTIONS: { label: string; value: UserSortOrder }[] = [
  { label: '가입일 최신순', value: 'createdAt_desc' },
  { label: '가입일 오래된순', value: 'createdAt_asc' },
];

const UserList = () => {
  const { page, setPage, sort, setSort, selectedIdx, setSelectedIdx } = useUserSearchStore();
  const { data, isLoading, isError } = useAdminUserList();
  const [sortOpen, setSortOpen] = useState(false);

  const selectedSort = SORT_OPTIONS.find((o) => o.value === sort) ?? SORT_OPTIONS[0];

  const content = (() => {
    if (isLoading) {
      return (
        <div className="flex h-40 items-center justify-center text-sm text-gray-400">
          불러오는 중...
        </div>
      );
    }
    if (isError) {
      return (
        <div className="flex h-40 items-center justify-center text-sm text-red">
          데이터를 불러오지 못했어요.
        </div>
      );
    }
    if (!data || data.data.length === 0) {
      return (
        <div className="flex h-40 items-center justify-center text-sm text-gray-400">
          검색 결과가 없어요.
        </div>
      );
    }
    return (
      <>
        <div className="flex flex-col divide-y divide-gray-50 px-4 pb-3">
          {data.data.map((user) => {
            const isSelected = selectedIdx === user.idx;
            return (
              <button
                key={user.idx}
                onClick={() => setSelectedIdx(user.idx)}
                className={`flex w-full items-center justify-between rounded-sm px-3 py-3 text-left transition-colors ${
                  isSelected ? 'bg-lightBlue' : 'hover:bg-gray-50'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-base font-semibold text-gray-900">{user.name}</span>
                    <span className="text-sm text-gray-400">· {user.idx}</span>
                  </div>
                  <p className="mt-0.5 text-sm text-gray-500">{user.email}</p>
                </div>
                <div className="ml-3 flex shrink-0 items-center gap-1.5">
                  {user.provider && (
                    <span className="inline-flex items-center rounded-xs bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-600">
                      {PROVIDER_LABEL[user.provider] ?? user.provider}
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center rounded-xs px-2.5 py-1 text-xs font-semibold ${STATUS_BADGE[user.status] ?? 'bg-gray-100 text-gray-600'}`}
                  >
                    {STATUS_LABEL[user.status] ?? user.status}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* 페이지네이션 */}
        {data.totalPages > 1 && (
          <div className="flex items-center justify-center gap-1 px-4 py-2">
            <button
              onClick={() => setPage(page - 1)}
              disabled={page <= 1}
              className="h-7 w-7 rounded text-sm text-gray-500 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-30"
            >
              ‹
            </button>
            {Array.from({ length: data.totalPages }, (_, i) => i + 1)
              .filter((p) => p === 1 || p === data.totalPages || Math.abs(p - page) <= 1)
              .reduce<(number | '...')[]>((acc, p, idx, arr) => {
                if (idx > 0 && p - (arr[idx - 1] as number) > 1) acc.push('...');
                acc.push(p);
                return acc;
              }, [])
              .map((p, i) =>
                p === '...' ? (
                  <span key={`e-${i}`} className="px-1 text-xs text-gray-400">...</span>
                ) : (
                  <button
                    key={p}
                    onClick={() => setPage(p as number)}
                    className={`h-7 w-7 rounded text-xs font-medium ${
                      page === p ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    {p}
                  </button>
                ),
              )}
            <button
              onClick={() => setPage(page + 1)}
              disabled={page >= data.totalPages}
              className="h-7 w-7 rounded text-sm text-gray-500 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-30"
            >
              ›
            </button>
          </div>
        )}
      </>
    );
  })();

  return (
    <div className="rounded-lg border border-gray-100 bg-white">
      {/* 헤더 */}
      <div className="flex items-center justify-between px-4 py-3">
        <span className="text-lg font-bold text-gray-900">
          회원{' '}
          <span className="text-blue">{data?.total.toLocaleString() ?? '-'}</span>명
        </span>

        {/* 정렬 */}
        <div className="relative flex items-center gap-2">
          <span className="flex items-center gap-1 text-sm text-gray-500">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="7" y1="20" x2="7" y2="4" />
              <polyline points="3 8 7 4 11 8" />
              <line x1="17" y1="4" x2="17" y2="20" />
              <polyline points="13 16 17 20 21 16" />
            </svg>
            정렬
          </span>
          <button
            onClick={() => setSortOpen((prev) => !prev)}
            className="flex items-center gap-1.5 rounded-md border border-gray-200 bg-gray-100 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-200"
          >
            <span>{selectedSort.label}</span>
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>

          {sortOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setSortOpen(false)} />
              <div className="absolute right-0 top-full z-20 mt-1 w-36 overflow-hidden rounded-lg border border-gray-100 bg-white shadow-md">
                {SORT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => { setSort(opt.value); setSortOpen(false); }}
                    className={`flex w-full items-center px-3 py-2 text-sm transition-colors hover:bg-gray-50 ${
                      sort === opt.value ? 'font-bold text-gray-900' : 'font-medium text-gray-600'
                    }`}
                  >
                    {opt.label}
                    {sort === opt.value && (
                      <svg className="ml-auto" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* 목록 + 페이지네이션 */}
      {content}
    </div>
  );
};

export default UserList;
