/**
 * @role: features/hooks — 회원별 게시글 이력 조회
 * @rule: 상태·사이드이펙트 담당, UI 포함 금지
 */
import { useInfiniteQuery } from '@tanstack/react-query';
import { useCurrentUser } from '@/features/Auth/hooks/useCurrentUser';
import { fetchUserBoards } from '../api/adminUsersApi';

export function useUserBoards(idx: string) {
  const { user } = useCurrentUser();
  // 게시글 목록 API 는 board:manage 권한 필요
  const canRead = (user?.permissions ?? []).includes('board:manage');

  const query = useInfiniteQuery({
    queryKey: ['admin', 'users', idx, 'boards'],
    queryFn: ({ pageParam }) => fetchUserBoards(idx, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    enabled: !!idx && canRead,
    staleTime: 0,
  });

  const items = query.data?.pages.flatMap((p) => p.data) ?? [];
  const total = query.data?.pages[0]?.total;

  return { ...query, items, total, canRead };
}
