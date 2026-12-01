/**
 * @role: features/hooks — 회원 대상 어드민 작업(감사 로그) 조회
 * @rule: 상태·사이드이펙트 담당, UI 포함 금지
 */
import { useInfiniteQuery } from '@tanstack/react-query';
import { fetchUserAuditLogs } from '../api/adminUsersApi';

export function useUserAuditLogs(idx: string) {
  const query = useInfiniteQuery({
    queryKey: ['admin', 'users', idx, 'audit'],
    queryFn: ({ pageParam }) => fetchUserAuditLogs(idx, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    enabled: !!idx,
    staleTime: 0,
  });

  const items = query.data?.pages.flatMap((p) => p.items) ?? [];

  return { ...query, items };
}
