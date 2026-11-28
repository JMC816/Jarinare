/**
 * @role: widgets/ui — 회원 검색 영역
 * @rule: 렌더링만 담당
 */
import { useState } from 'react';
import { useUserSearchStore } from '@/features/Admin/Users/model/useUserSearchStore';
import type { UserProvider, UserSearchField, UserStatus } from '@/features/Admin/Users/types/userAdminType';

const PROVIDERS: { label: string; value: UserProvider | 'all' }[] = [
  { label: '전체', value: 'all' },
  { label: '이메일', value: 'email' },
  { label: '카카오', value: 'kakao' },
  { label: '구글', value: 'google' },
  { label: '깃허브', value: 'github' },
];

const STATUSES: { label: string; value: UserStatus | 'all' }[] = [
  { label: '전체', value: 'all' },
  { label: '정상', value: 'active' },
  { label: '정지', value: 'suspended' },
];

const SEARCH_FIELDS: { label: string; value: UserSearchField }[] = [
  { label: '전체', value: 'all' },
  { label: '이메일', value: 'email' },
  { label: '이름', value: 'name' },
  { label: 'idx', value: 'idx' },
];

const UserSearchBar = () => {
  const { field, query, provider, status, setField, setQuery, setProvider, setStatus } =
    useUserSearchStore();
  const [inputValue, setInputValue] = useState(query);
  const [fieldOpen, setFieldOpen] = useState(false);

  const selectedField = SEARCH_FIELDS.find((f) => f.value === field) ?? SEARCH_FIELDS[0];

  const handleSearch = () => setQuery(inputValue);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') handleSearch();
  };

  return (
    <div className="rounded-lg border border-gray-100 bg-white p-4">
      <div className="flex items-center gap-2">
        {/* 검색 필드 선택 */}
        <div className="relative">
          <button
            onClick={() => setFieldOpen((prev) => !prev)}
            className="flex h-10 items-center gap-2 rounded-md border border-gray-200 bg-gray-50 px-3 text-sm font-bold text-gray-700 hover:bg-gray-100"
          >
            <span>{selectedField.label}</span>
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>

          {fieldOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setFieldOpen(false)} />
              <div className="absolute left-0 top-full z-20 mt-1 w-28 overflow-hidden rounded-lg border border-gray-100 bg-white shadow-md">
                {SEARCH_FIELDS.map((f) => (
                  <button
                    key={f.value}
                    onClick={() => { setField(f.value); setFieldOpen(false); }}
                    className={`flex w-full items-center px-3 py-2 text-sm transition-colors hover:bg-gray-50 ${
                      field === f.value ? 'font-bold text-gray-900' : 'font-medium text-gray-600'
                    }`}
                  >
                    {f.label}
                    {field === f.value && (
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
        <input
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="이메일, 이름 또는 idx로 검색"
          className="h-10 w-96 rounded-md border border-gray-200 bg-gray-50 px-4 text-sm focus:outline-none focus:ring-1 focus:ring-blue"
        />
        <button
          onClick={handleSearch}
          className="h-10 rounded-md bg-blue px-5 text-sm font-medium text-white hover:bg-blue/90"
        >
          검색
        </button>

        {/* 오른쪽 끝으로 밀기 */}
        <div className="flex-1" />

        {/* 가입 경로 */}
        <span className="text-sm text-gray-400">가입 경로</span>
        {PROVIDERS.map((p) => (
          <button
            key={p.value}
            onClick={() => setProvider(p.value)}
            className={`h-8 rounded-full px-3 text-sm transition-colors font-bold ${
              provider === p.value
                ? 'bg-gray-900 text-white'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {p.label}
          </button>
        ))}

        {/* 상태 */}
        <span className="ml-3 text-sm text-gray-400">상태</span>
        {STATUSES.map((s) => (
          <button
            key={s.value}
            onClick={() => setStatus(s.value)}
            className={`h-8 rounded-full px-3 text-sm transition-colors font-bold ${
              status === s.value
                ? 'bg-gray-900 text-white'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
};

export default UserSearchBar;
