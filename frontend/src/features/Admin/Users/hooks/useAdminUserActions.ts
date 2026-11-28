/**
 * @role: features/hooks — 어드민 회원 액션 mutation
 * @rule: 상태·사이드이펙트 담당, UI 포함 금지
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import {
  adjustUserPoints,
  forceLogoutUser,
  suspendUser,
  unsuspendUser,
} from '../api/adminUsersApi';

export function useAdminUserActions(idx: string) {
  const queryClient = useQueryClient();

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['admin', 'users', idx] });
    queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
  };

  const suspend = useMutation({
    mutationFn: ({ until, reason }: { until: string; reason: string }) =>
      suspendUser(idx, until, reason),
    onSuccess: invalidate,
  });

  const unsuspend = useMutation({
    mutationFn: () => unsuspendUser(idx),
    onSuccess: invalidate,
  });

  const forceLogout = useMutation({
    mutationFn: () => forceLogoutUser(idx),
    onSuccess: invalidate,
  });

  const adjustPoints = useMutation({
    mutationFn: ({ amount, reason }: { amount: number; reason: string }) =>
      adjustUserPoints(idx, amount, reason),
    onSuccess: invalidate,
  });

  // 포인트 조정 실패 사유 (예: 잔액 부족) — 서버 메시지 우선
  const adjustPointsError = adjustPoints.error
    ? (isAxiosError(adjustPoints.error) && adjustPoints.error.response?.data?.message) ||
      '포인트 조정에 실패했어요.'
    : undefined;

  return { suspend, unsuspend, forceLogout, adjustPoints, adjustPointsError };
}
