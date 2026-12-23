/**
 * @role: pages — 어드민 멤버십 등급 관리
 * @rule: 레이아웃 조합만 담당. 지금은 더미 데이터 (서버 연결 전)
 */
import { useState } from 'react';
import AdminLayout from '@/widgets/Admin/Layout/ui/AdminLayout';
import { useHasPermission } from '@/features/Auth/hooks/useHasPermission';
import {
  DUMMY_CRITERIA,
  DUMMY_DISTRIBUTION,
  DUMMY_HISTORY,
  baseDate,
  currentPeriod,
  findDummyMember,
} from '@/features/Admin/Membership/model/membershipDummy';
import type { TierCriteria } from '@/features/Admin/Membership/model/membershipTypes';
import { TierDistributionCard } from '@/widgets/Admin/Membership/ui/TierDistributionCard';
import { MemberLookupCard } from '@/widgets/Admin/Membership/ui/MemberLookupCard';
import { TierCriteriaCard } from '@/widgets/Admin/Membership/ui/TierCriteriaCard';
import { MemberTierHistoryCard } from '@/widgets/Admin/Membership/ui/MemberTierHistoryCard';

const AdminMembershipPage = () => {
  const canManage = useHasPermission('membership:manage');
  // 서버 연결 전 — 저장하면 화면에만 반영 (새로고침하면 원래대로)
  const [criteria, setCriteria] = useState<TierCriteria[]>(DUMMY_CRITERIA);
  const period = currentPeriod();

  return (
    <AdminLayout>
      <div className="flex flex-col gap-4 p-6">
        {/* 헤더 */}
        <div className="mb-1 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-black text-gray-900">
              멤버십 등급 관리
            </h1>
            <p className="mt-0.5 text-tiny text-gray-400">
              이번 회차 등급 산정 결과를 확인해요.
            </p>
          </div>
          <div className="rounded-md border border-gray-200 bg-white px-4 py-2 text-sm text-gray-500">
            현재 회차 <b className="ml-1.5 text-base text-gray-900">{period}</b>
          </div>
        </div>

        <div className="grid grid-cols-[1fr_minmax(320px,0.6fr)] gap-4">
          <TierDistributionCard items={DUMMY_DISTRIBUTION} />
          <MemberLookupCard criteria={criteria} onLookup={findDummyMember} />
        </div>

        <TierCriteriaCard
          saved={criteria}
          canManage={canManage}
          onSave={setCriteria}
        />

        <MemberTierHistoryCard
          rows={DUMMY_HISTORY}
          baseDate={baseDate()}
          period={period}
        />
      </div>
    </AdminLayout>
  );
};

export default AdminMembershipPage;
