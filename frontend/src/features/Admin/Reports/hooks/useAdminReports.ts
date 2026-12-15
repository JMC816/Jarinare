/**
 * @role: features/hooks — 어드민 신고 관리 (게시글·댓글 단위) 조회·처리
 * @rule: 상태·사이드이펙트 담당, UI 포함 금지
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import {
  getReportedTargetApi,
  getReportStatsApi,
  listReportedTargetsApi,
  resolveReportedTargetApi,
  type ReportedTargetListParams,
  type ReportPeriod,
  type ReportTargetKind,
} from '../api/adminReportsApi';

const KEY = ['admin', 'reports'] as const;

export function useReportStats(kind: ReportTargetKind, period: ReportPeriod) {
  return useQuery({
    queryKey: [...KEY, 'stats', kind, period],
    queryFn: () => getReportStatsApi(kind, period),
    staleTime: 0,
  });
}

export function useReportedTargets(
  kind: ReportTargetKind,
  params: ReportedTargetListParams,
) {
  return useQuery({
    queryKey: [...KEY, 'targets', kind, params],
    queryFn: () => listReportedTargetsApi(kind, params),
    // 같은 종류(게시글/댓글) 안에서 필터·페이지를 바꿀 때만 이전 목록 유지
    placeholderData: (prev) =>
      prev?.data[0]?.kind === kind ? prev : undefined,
    staleTime: 0,
  });
}

export function useReportedTarget(
  kind: ReportTargetKind,
  targetId: string | null,
  page: number,
  limit: number,
) {
  return useQuery({
    queryKey: [...KEY, 'target', kind, targetId, page, limit],
    queryFn: () => getReportedTargetApi(kind, targetId!, { page, limit }),
    enabled: !!targetId,
    // 같은 대상의 신고 내역 페이지를 넘길 때만 이전 데이터 유지 — 다른 대상 내용이 잠깐이라도 보이면 안 됨
    placeholderData: (prev) =>
      prev?.kind === kind && prev.targetId === targetId ? prev : undefined,
    staleTime: 0,
  });
}

type ResolveVars = { kind: ReportTargetKind; targetId: string; memo?: string };

export function useResolveReportedTarget() {
  const queryClient = useQueryClient();
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: KEY });

  const hide = useMutation({
    mutationFn: ({ kind, targetId, memo }: ResolveVars) =>
      resolveReportedTargetApi(kind, targetId, 'hide', memo),
    onSuccess,
  });
  const reject = useMutation({
    mutationFn: ({ kind, targetId, memo }: ResolveVars) =>
      resolveReportedTargetApi(kind, targetId, 'reject', memo),
    onSuccess,
  });

  const error = hide.error ?? reject.error;
  const errorMessage = error
    ? (isAxiosError(error) && error.response?.data?.message) ||
      '처리 중 오류가 발생했습니다.'
    : undefined;

  return {
    hide,
    reject,
    isPending: hide.isPending || reject.isPending,
    errorMessage,
  };
}
