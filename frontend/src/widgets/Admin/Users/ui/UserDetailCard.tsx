/**
 * @role: widgets/ui — 회원 상세 카드
 * @rule: 렌더링만 담당
 */
import { useState } from 'react';
import { useAdminUserDetail } from '@/features/Admin/Users/hooks/useAdminUserDetail';
import { useAdminUserActions } from '@/features/Admin/Users/hooks/useAdminUserActions';
import { useHasPermission } from '@/features/Auth/hooks/useHasPermission';
import { useViewFullField } from '@/features/Admin/Users/hooks/useViewFullField';
import {
  SuspendModal,
  UnsuspendModal,
  ForceLogoutModal,
  PointAdjustModal,
} from './UserActionModals';

type ModalType = 'suspend' | 'unsuspend' | 'forceLogout' | 'pointAdjust' | null;

interface Props {
  idx: string;
}

const STATUS_BADGE: Record<string, string> = {
  active: 'bg-green/10 text-green',
  suspended: 'bg-lightImpossible text-red',
};

const STATUS_LABEL: Record<string, string> = {
  active: '정상',
  suspended: '정지',
};

const Row = ({
  label,
  value,
  onViewFull,
  isPending,
}: {
  label: string;
  value: React.ReactNode;
  onViewFull?: () => void;
  isPending?: boolean;
}) => (
  <div className="flex items-start gap-4 border-b border-gray-50 py-3 last:border-0">
    <span className="w-28 shrink-0 text-xs text-gray-400">{label}</span>
    <span className="break-all text-sm text-gray-800">{value ?? '-'}</span>
    {onViewFull && (
      <button
        onClick={onViewFull}
        disabled={isPending}
        className="ml-auto shrink-0 text-xs text-blue hover:underline disabled:opacity-50"
      >
        원문 보기
      </button>
    )}
  </div>
);

const UserDetailCard = ({ idx }: Props) => {
  const [modal, setModal] = useState<ModalType>(null);
  const { data, isLoading, isError } = useAdminUserDetail(idx);
  const { fullValues, viewFull, isPending: isViewingFull, isError: isViewFullError } =
    useViewFullField(idx);
  const {
    suspend,
    unsuspend,
    forceLogout,
    adjustPoints,
    suspendError,
    unsuspendError,
    forceLogoutError,
    adjustPointsError,
    resetActions,
  } = useAdminUserActions(idx);
  const canSuspend = useHasPermission('user:suspend');
  const canAdjustPoint = useHasPermission('point:adjust');

  const closeModal = () => {
    setModal(null);
    resetActions();
  };

  if (isLoading) {
    return (
      <div className="flex h-40 items-center justify-center text-sm text-gray-400">
        불러오는 중...
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex h-40 items-center justify-center text-sm text-red">
        데이터를 불러오지 못했어요.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* 기본 정보 */}
      <div className="rounded-lg border border-gray-100 bg-white p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-700">기본 정보</h2>
          <span className={`text-xs ${isViewFullError ? 'text-red' : 'text-gray-400'}`}>
            {isViewFullError ? '원문을 불러오지 못했어요.' : '원문 보기는 감사 로그에 기록돼요'}
          </span>
        </div>
        <Row label="idx" value={<span className="font-mono">{data.idx}</span>} />
        <Row
          label="이름"
          value={fullValues.name ?? data.name}
          onViewFull={fullValues.name === undefined ? () => viewFull('name') : undefined}
          isPending={isViewingFull}
        />
        <Row
          label="이메일"
          value={fullValues.email ?? data.email}
          onViewFull={fullValues.email === undefined ? () => viewFull('email') : undefined}
          isPending={isViewingFull}
        />
        <Row
          label="상태"
          value={
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE[data.status] ?? 'bg-gray-100 text-gray-600'}`}
            >
              {STATUS_LABEL[data.status] ?? data.status}
            </span>
          }
        />
        <Row label="멤버십 티어 ID" value={data.membershipTierId} />
        <Row
          label="가입일"
          value={new Date(data.createdAt).toLocaleDateString('ko-KR', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })}
        />
      </div>

      {/* 정지 정보 */}
      {data.status === 'suspended' && (
        <div className="rounded-lg border border-red/20 bg-lightImpossible p-5">
          <h2 className="mb-3 text-sm font-semibold text-red">정지 정보</h2>
          <Row
            label="정지 종료일"
            value={
              data.suspendedUntil
                ? new Date(data.suspendedUntil).toLocaleDateString('ko-KR', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '무기한'
            }
          />
          <Row label="정지 사유" value={data.suspendReason} />
        </div>
      )}

      {/* 액션 버튼 — 권한이 있는 것만 표시 */}
      {(canSuspend || canAdjustPoint) && (
        <div className="flex flex-wrap gap-2">
          {canSuspend && data.status === 'active' && (
            <button
              onClick={() => setModal('suspend')}
              className="rounded-md bg-red px-4 py-2 text-sm font-medium text-white hover:bg-red/90"
            >
              정지
            </button>
          )}
          {canSuspend && data.status !== 'active' && (
            <button
              onClick={() => setModal('unsuspend')}
              className="rounded-md bg-green px-4 py-2 text-sm font-medium text-white hover:bg-green/90"
            >
              정지 해제
            </button>
          )}
          {canSuspend && (
            <button
              onClick={() => setModal('forceLogout')}
              className="rounded-md border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
            >
              강제 로그아웃
            </button>
          )}
          {canAdjustPoint && (
            <button
              onClick={() => setModal('pointAdjust')}
              className="rounded-md border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
            >
              포인트 조정
            </button>
          )}
        </div>
      )}

      {/* 모달 */}
      {modal === 'suspend' && (
        <SuspendModal
          onClose={closeModal}
          onConfirm={(until, reason) =>
            suspend.mutate({ until, reason }, { onSuccess: closeModal })
          }
          isPending={suspend.isPending}
          errorMessage={suspendError}
        />
      )}
      {modal === 'unsuspend' && (
        <UnsuspendModal
          onClose={closeModal}
          onConfirm={() => unsuspend.mutate(undefined, { onSuccess: closeModal })}
          isPending={unsuspend.isPending}
          errorMessage={unsuspendError}
        />
      )}
      {modal === 'forceLogout' && (
        <ForceLogoutModal
          onClose={closeModal}
          onConfirm={() => forceLogout.mutate(undefined, { onSuccess: closeModal })}
          isPending={forceLogout.isPending}
          errorMessage={forceLogoutError}
        />
      )}
      {modal === 'pointAdjust' && (
        <PointAdjustModal
          onClose={closeModal}
          onConfirm={(amount, reason) =>
            adjustPoints.mutate({ amount, reason }, { onSuccess: closeModal })
          }
          isPending={adjustPoints.isPending}
          errorMessage={adjustPointsError}
        />
      )}
    </div>
  );
};

export default UserDetailCard;
