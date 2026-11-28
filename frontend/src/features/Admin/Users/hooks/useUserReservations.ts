/**
 * @role: features/hooks — 회원별 예매 이력 조회
 * @rule: 상태·사이드이펙트 담당, UI 포함 금지
 */
import { useInfiniteQuery } from '@tanstack/react-query';
import { useCurrentUser } from '@/features/Auth/hooks/useCurrentUser';
import { fetchUserReservations } from '../api/adminUsersApi';
import type {
  AdminUserReservationItem,
  ReservationDisplayStatus,
} from '../types/userAdminType';

// 도착 예정 시각(YYYYMMDDHHmmss, KST)이 지났으면 이용완료
function toDisplayStatus(r: AdminUserReservationItem): ReservationDisplayStatus {
  if (r.status === 'canceled') return 'canceled';
  const t = r.trip?.arrPlandTime;
  if (!t || t.length < 12) return 'reserved';
  const arrival = new Date(
    `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}T${t.slice(8, 10)}:${t.slice(10, 12)}:00+09:00`,
  );
  return arrival.getTime() < Date.now() ? 'used' : 'reserved';
}

export function useUserReservations(idx: string) {
  const { user } = useCurrentUser();
  // 예매 목록 API 는 reservation:read 권한 필요
  const canRead = (user?.permissions ?? []).includes('reservation:read');

  const query = useInfiniteQuery({
    queryKey: ['admin', 'users', idx, 'reservations'],
    queryFn: ({ pageParam }) => fetchUserReservations(idx, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    enabled: !!idx && canRead,
    staleTime: 0,
  });

  const items =
    query.data?.pages.flatMap((p) =>
      p.data.map((r) => ({ ...r, displayStatus: toDisplayStatus(r) })),
    ) ?? [];
  const total = query.data?.pages[0]?.total;

  return { ...query, items, total, canRead };
}
