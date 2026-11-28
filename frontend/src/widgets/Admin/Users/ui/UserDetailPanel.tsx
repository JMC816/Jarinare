/**
 * @role: widgets/ui — 회원 상세 우측 패널
 * @rule: 렌더링만 담당
 */
import { useState } from 'react';
import { useAdminUserDetail } from '@/features/Admin/Users/hooks/useAdminUserDetail';
import { useAdminUserActions } from '@/features/Admin/Users/hooks/useAdminUserActions';
import {
  SuspendModal,
  UnsuspendModal,
  ForceLogoutModal,
  PointAdjustModal,
} from './UserActionModals';
import UserHistorySection from './UserHistorySection';
import { useUserReservations } from '@/features/Admin/Users/hooks/useUserReservations';
import { useUserBoards } from '@/features/Admin/Users/hooks/useUserBoards';
import { useUserReports } from '@/features/Admin/Users/hooks/useUserReports';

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

const PROVIDER_LABEL: Record<string, string> = {
  email: '이메일',
  kakao: '카카오',
  google: '구글',
  github: '깃허브',
};

const StatCard = ({
  label,
  value,
  valueClassName = 'text-gray-900',
}: {
  label: string;
  value: string;
  valueClassName?: string;
}) => (
  <div className="flex flex-col gap-1 rounded-lg bg-gray-50 p-4">
    <span className="text-sm text-gray-400">{label}</span>
    <span className={`text-lg font-bold ${valueClassName}`}>{value}</span>
  </div>
);

const InfoRow = ({
  label,
  value,
  onViewFull,
}: {
  label: string;
  value: string;
  onViewFull?: () => void;
}) => (
  <div className="flex items-center justify-between border-b border-gray-50 py-3 last:border-0">
    <span className="w-16 shrink-0 text-sm text-gray-400">{label}</span>
    <span className="flex-1 text-base font-bold text-gray-900">{value}</span>
    {onViewFull && (
      <button
        onClick={onViewFull}
        className="ml-3 shrink-0 rounded-xs bg-gray-100 px-4 py-1.5 text-tiny font-bold text-gray-500 hover:bg-gray-200"
      >
        원문 보기
      </button>
    )}
  </div>
);

const UserDetailPanel = ({ idx }: Props) => {
  const [modal, setModal] = useState<ModalType>(null);
  const [fullFields, setFullFields] = useState<Set<string>>(new Set());
  const [lastField, setLastField] = useState<string>();
  const full = fullFields.size > 0;

  // 기본(마스킹) 데이터와 원문 데이터를 분리 조회 — 원문 보기를 누른 필드만 원문 표시
  const { data, isLoading, isError } = useAdminUserDetail(idx, false);
  const { data: fullData } = useAdminUserDetail(idx, full, lastField);
  const fullSource = full ? fullData : undefined;
  const { suspend, unsuspend, forceLogout, adjustPoints, adjustPointsError } =
    useAdminUserActions(idx);
  // 통계 카드 — 각 이력 탭 1페이지 조회의 total 사용 (탭과 캐시 공유)
  const reservations = useUserReservations(idx);
  const boards = useUserBoards(idx);
  const reports = useUserReports(idx);
  const countText = (total: number | undefined, unit: string) =>
    total === undefined ? '-' : `${total.toLocaleString()}${unit}`;

  const closeModal = () => {
    setModal(null);
    adjustPoints.reset();
  };

  // 항목별로 원문 조회 — 조회 키에 항목이 들어가 항목마다 서버 조회·감사 로그 기록
  const handleViewFull = (field: string) => {
    setLastField(field);
    setFullFields((prev) => new Set(prev).add(field));
  };

  if (isLoading) {
    return (
      <div className="flex h-60 items-center justify-center rounded-lg border border-gray-100 bg-white text-sm text-gray-400">
        불러오는 중...
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex h-60 items-center justify-center rounded-lg border border-gray-100 bg-white text-sm text-red">
        데이터를 불러오지 못했어요.
      </div>
    );
  }

  const joinedAt = new Date(data.createdAt).toLocaleDateString('ko-KR');

  return (
    <div className="flex flex-col gap-4">
      {/* 프로필 카드 */}
      <div className="flex flex-col gap-4 rounded-lg border border-gray-100 bg-white p-5">
        {/* 헤더 */}
        <div className="flex items-start gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gray-200">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="#9ca3af">
              <path d="M12 12c2.7 0 5-2.3 5-5S14.7 2 12 2 7 4.3 7 7s2.3 5 5 5zm0 2c-3.3 0-10 1.7-10 5v2h20v-2c0-3.3-6.7-5-10-5z" />
            </svg>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-bold text-gray-900">{data.name}</span>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_BADGE[data.status] ?? 'bg-gray-100 text-gray-600'}`}
              >
                {STATUS_LABEL[data.status] ?? data.status}
              </span>
              {data.provider && (
                <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-600">
                  {PROVIDER_LABEL[data.provider] ?? data.provider} 가입
                </span>
              )}
            </div>
            <p className="mt-0.5 text-sm text-gray-400">
              idx {data.idx} · 가입 {joinedAt}
            </p>
          </div>
        </div>

        {/* 액션 버튼 */}
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setModal('pointAdjust')}
            className="rounded-md bg-lightBlue px-6 py-2.5 text-base font-bold text-blue hover:bg-blue/20"
          >
            포인트 지급·차감
          </button>
          <button
            onClick={() => setModal('forceLogout')}
            className="rounded-md bg-gray-100 px-6 py-2.5 text-base font-bold text-gray-700 hover:bg-gray-200"
          >
            강제 로그아웃
          </button>
          {data.status === 'active' ? (
            <button
              onClick={() => setModal('suspend')}
              className="rounded-md bg-lightImpossible px-6 py-2.5 text-base font-bold text-red hover:bg-red/20"
            >
              정지하기
            </button>
          ) : (
            <button
              onClick={() => setModal('unsuspend')}
              className="rounded-md bg-green/10 px-6 py-2.5 text-base font-bold text-green hover:bg-green/20"
            >
              정지 해제
            </button>
          )}
        </div>

        {/* 통계 그리드 */}
        <div className="grid grid-cols-4 gap-3">
          <StatCard label="포인트 잔액" value={`${(data.point ?? 0).toLocaleString()}P`} valueClassName="text-blue" />
          <StatCard label="예매" value={countText(reservations.total, '건')} />
          <StatCard label="게시글" value={countText(boards.total, '개')} />
          <StatCard label="받은 신고" value={countText(reports.total, '건')} valueClassName="text-red" />
        </div>

        {/* 개인정보 */}
        <div>
          <div className="flex items-center justify-between border-b border-gray-50 pb-3">
            <span className="text-base font-semibold text-gray-800">개인정보</span>
            <span className="text-sm text-gray-400">원문 보기는 감사 로그에 기록돼요</span>
          </div>
          <InfoRow
            label="이름"
            value={fullFields.has('name') && fullSource ? fullSource.name : data.name}
            onViewFull={fullFields.has('name') ? undefined : () => handleViewFull('name')}
          />
          <InfoRow
            label="이메일"
            value={fullFields.has('email') && fullSource ? fullSource.email : data.email}
            onViewFull={fullFields.has('email') ? undefined : () => handleViewFull('email')}
          />
          <InfoRow label="휴대폰" value="-" />
        </div>

        {/* 정지 정보 */}
        {data.status === 'suspended' && (
          <div className="rounded-lg border border-red/20 bg-lightImpossible p-4">
            <p className="mb-2 text-sm font-semibold text-red">정지 정보</p>
            <p className="text-sm text-red">
              종료:{' '}
              {data.suspendedUntil
                ? new Date(data.suspendedUntil).toLocaleDateString('ko-KR', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '무기한'}
            </p>
            {data.suspendReason && (
              <p className="mt-1 text-sm text-red">사유: {data.suspendReason}</p>
            )}
          </div>
        )}
      </div>

      {/* 이력 카드 */}
      <UserHistorySection key={idx} idx={idx} />

      {/* 모달 */}
      {modal === 'suspend' && (
        <SuspendModal
          onClose={closeModal}
          onConfirm={(until, reason) =>
            suspend.mutate({ until, reason }, { onSuccess: closeModal })
          }
          isPending={suspend.isPending}
        />
      )}
      {modal === 'unsuspend' && (
        <UnsuspendModal
          onClose={closeModal}
          onConfirm={() => unsuspend.mutate(undefined, { onSuccess: closeModal })}
          isPending={unsuspend.isPending}
        />
      )}
      {modal === 'forceLogout' && (
        <ForceLogoutModal
          onClose={closeModal}
          onConfirm={() => forceLogout.mutate(undefined, { onSuccess: closeModal })}
          isPending={forceLogout.isPending}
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

export default UserDetailPanel;
