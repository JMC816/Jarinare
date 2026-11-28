/**
 * @role: features/hooks — 회원별 포인트 이력 조회
 * @rule: 상태·사이드이펙트 담당, UI 포함 금지
 */
import { useInfiniteQuery } from '@tanstack/react-query';
import { fetchUserPoints } from '../api/adminUsersApi';

export function useUserPoints(idx: string) {
  const query = useInfiniteQuery({
    queryKey: ['admin', 'users', idx, 'points'],
    queryFn: ({ pageParam }) => fetchUserPoints(idx, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    enabled: !!idx,
    staleTime: 0,
  });

  const items = query.data?.pages.flatMap((p) => p.data) ?? [];
  const total = query.data?.pages[0]?.total;

  return { ...query, items, total };
}
