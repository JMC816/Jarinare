/**
 * @role: features/hooks — 어드민 회원 상세 조회 (마스킹)
 * @rule: 상태·사이드이펙트 담당, UI 포함 금지
 */
import { useQuery } from '@tanstack/react-query';
import { fetchAdminUser } from '../api/adminUsersApi';

export function useAdminUserDetail(idx: string) {
  return useQuery({
    queryKey: ['admin', 'users', idx, 'detail'],
    queryFn: () => fetchAdminUser(idx),
    enabled: !!idx,
    staleTime: 0,
  });
}
