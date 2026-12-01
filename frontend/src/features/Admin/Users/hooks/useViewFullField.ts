/**
 * @role: features/hooks — 회원 개인정보 항목별 원문 보기
 * @rule: 원문은 컴포넌트 state 에만 보관, React Query 캐시 저장 금지
 */
import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { fetchAdminUserFullField } from '../api/adminUsersApi';
import type { AdminUserFullField } from '../types/userAdminType';

export function useViewFullField(idx: string) {
  const [fullValues, setFullValues] = useState<
    Partial<Record<AdminUserFullField, string>>
  >({});
  const isRequesting = useRef(false);

  const { mutate, isPending, isError } = useMutation({
    // 반환값은 mutation 캐시에 남으므로 원문을 반환하지 않고 state 에만 저장
    mutationFn: async (field: AdminUserFullField) => {
      const value = await fetchAdminUserFullField(idx, field);
      setFullValues((prev) => ({ ...prev, [field]: value }));
    },
    // 오프라인이면 대기하지 않고 실패 처리 (재연결 시 자동 호출 방지)
    networkMode: 'always',
    retry: false,
    onSettled: () => {
      isRequesting.current = false;
    },
  });

  // 연속 클릭 시 중복 호출 방지 (버튼이 비활성화되기 전의 클릭 포함)
  const viewFull = (field: AdminUserFullField) => {
    if (isRequesting.current || fullValues[field] !== undefined) return;
    isRequesting.current = true;
    mutate(field);
  };

  return { fullValues, viewFull, isPending, isError };
}
