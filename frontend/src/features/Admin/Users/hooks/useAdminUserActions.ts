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

// 실패 사유 — 서버 메시지 우선, 없으면(네트워크 오류 등) 기본 문구
const getErrorMessage = (error: Error | null, fallback: string): string | undefined =>
  error
    ? (isAxiosError(error) && error.response?.data?.message) || fallback
    : undefined;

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

  // 모달을 닫을 때 호출 — 다시 열었을 때 이전 실패 문구가 남지 않도록 초기화
  const resetActions = () => {
    suspend.reset();
    unsuspend.reset();
    forceLogout.reset();
    adjustPoints.reset();
  };

  return {
    suspend,
    unsuspend,
    forceLogout,
    adjustPoints,
    suspendError: getErrorMessage(suspend.error, '회원 정지에 실패했어요.'),
    unsuspendError: getErrorMessage(unsuspend.error, '정지 해제에 실패했어요.'),
    forceLogoutError: getErrorMessage(forceLogout.error, '강제 로그아웃에 실패했어요.'),
    adjustPointsError: getErrorMessage(adjustPoints.error, '포인트 조정에 실패했어요.'),
    resetActions,
  };
}
