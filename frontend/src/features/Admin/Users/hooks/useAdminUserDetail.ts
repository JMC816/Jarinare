/**
 * @role: features/hooks — 어드민 회원 상세 조회
 * @rule: 상태·사이드이펙트 담당, UI 포함 금지
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchAdminUser } from '../api/adminUsersApi';

// field: 원문 조회한 항목 — 감사 로그에 항목별로 기록됨
export function useAdminUserDetail(idx: string, full = false, field?: string) {
  return useQuery({
    queryKey: ['admin', 'users', idx, { full, field }],
    queryFn: () => fetchAdminUser(idx, full, field),
    enabled: !!idx,
    staleTime: 0,
    placeholderData: keepPreviousData,
  });
}
