/**
 * @role: features/hooks — 어드민 회원 목록 조회
 * @rule: 상태·사이드이펙트 담당, UI 포함 금지
 */
import { useQuery } from '@tanstack/react-query';
import { useUserSearchStore } from '../model/useUserSearchStore';
import { fetchAdminUserList } from '../api/adminUsersApi';

export function useAdminUserList() {
  const { query, status, provider, page } = useUserSearchStore();

  return useQuery({
    queryKey: ['admin', 'users', { query, status, provider, page }],
    queryFn: () =>
      fetchAdminUserList({
        q: query || undefined,
        status,
        provider,
        page,
      }),
  });
}
