/**
 * @role: features/hooks — 어드민 회원 목록 조회
 * @rule: 상태·사이드이펙트 담당, UI 포함 금지
 */
import { useQuery } from '@tanstack/react-query';
import { useUserSearchStore } from '../model/useUserSearchStore';
import { fetchAdminUserList } from '../api/adminUsersApi';

export function useAdminUserList() {
  const { query, field, sort, status, provider, page } = useUserSearchStore();
  const q = query.trim();
  // 검색어가 없으면 검색 대상은 의미가 없으므로 바꿔도 다시 조회하지 않음
  const searchField = q ? field : 'all';

  return useQuery({
    queryKey: ['admin', 'users', { q, field: searchField, sort, status, provider, page }],
    queryFn: () =>
      fetchAdminUserList({
        q: q || undefined,
        field: searchField,
        sort,
        status,
        provider,
        page,
      }),
  });
}
