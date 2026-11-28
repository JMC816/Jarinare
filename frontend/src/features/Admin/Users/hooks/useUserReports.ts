/**
 * @role: features/hooks — 회원이 받은 신고 이력 조회
 * @rule: 상태·사이드이펙트 담당, UI 포함 금지
 */
import { useInfiniteQuery } from '@tanstack/react-query';
import { useCurrentUser } from '@/features/Auth/hooks/useCurrentUser';
import { fetchUserReports } from '../api/adminUsersApi';

export function useUserReports(idx: string) {
  const { user } = useCurrentUser();
  // 신고 목록 API 는 report:read 권한 필요
  const canRead = (user?.permissions ?? []).includes('report:read');

  const query = useInfiniteQuery({
    queryKey: ['admin', 'users', idx, 'reports'],
    queryFn: ({ pageParam }) => fetchUserReports(idx, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    enabled: !!idx && canRead,
    staleTime: 0,
  });

  const items = query.data?.pages.flatMap((p) => p.data) ?? [];
  const total = query.data?.pages[0]?.total;

  return { ...query, items, total, canRead };
}
