/**
 * @role: widgets/ui — 회원 이용 이력 + 어드민 작업 섹션
 * @rule: 렌더링만 담당
 */
import { useState } from 'react';
import { suspendUntilLabel } from '@/shared/lib/suspensionLabel';
import { useUserAuditLogs } from '@/features/Admin/Users/hooks/useUserAuditLogs';
import type { AdminAuditLogItem } from '@/features/Admin/Users/types/userAdminType';
import { useUserBoards } from '@/features/Admin/Users/hooks/useUserBoards';
import { useUserPoints } from '@/features/Admin/Users/hooks/useUserPoints';
import { useUserReports } from '@/features/Admin/Users/hooks/useUserReports';
import { useUserReservations } from '@/features/Admin/Users/hooks/useUserReservations';

type HistoryTab = '예매' | '포인트' | '게시글' | '신고' | '어드민 작업';

const TABS: HistoryTab[] = ['예매', '포인트', '게시글', '신고', '어드민 작업'];

/* ── 빈 테이블 공통 ── */
const EmptyRow = ({ cols }: { cols: number }) => (
  <tr>
    <td colSpan={cols} className="py-8 text-center text-tiny font-normal text-gray-400">
      이력이 없어요.
    </td>
  </tr>
);

const Th = ({ children }: { children: React.ReactNode }) => (
  <th className="px-3 py-2.5 text-left text-tiny font-medium text-gray-400">{children}</th>
);

const formatDateTime = (value: string) =>
  new Date(value).toLocaleString('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

const StatusRow = ({ cols, text, className = 'text-gray-400' }: { cols: number; text: string; className?: string }) => (
  <tr>
    <td colSpan={cols} className={`py-8 text-center text-tiny font-normal ${className}`}>
      {text}
    </td>
  </tr>
);

/* ── 더 보기 공통 ── */
const MoreButton = ({
  hasNextPage,
  isFetching,
  onClick,
}: {
  hasNextPage: boolean;
  isFetching: boolean;
  onClick: () => void;
}) =>
  hasNextPage ? (
    <div className="mt-2 flex justify-center">
      <button
        onClick={onClick}
        disabled={isFetching}
        className="rounded-md px-4 py-2 text-tiny font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50"
      >
        {isFetching ? '불러오는 중...' : '더 보기'}
      </button>
    </div>
  ) : null;

/* ── 예매 테이블 ── */
const RESERVATION_STATUS: Record<string, { label: string; className: string }> = {
  reserved: { label: '예매완료', className: 'text-blue' },
  used: { label: '이용완료', className: 'text-gray-400' },
  canceled: { label: '예매취소', className: 'text-red' },
};

const ReservationTable = ({ idx }: { idx: string }) => {
  const { items, isLoading, isError, canRead, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useUserReservations(idx);

  const body = (() => {
    if (!canRead) return <StatusRow cols={5} text="예매 조회 권한이 없어요." />;
    if (isLoading) return <StatusRow cols={5} text="불러오는 중..." />;
    if (isError) return <StatusRow cols={5} text="데이터를 불러오지 못했어요." className="text-red" />;
    if (items.length === 0) return <EmptyRow cols={5} />;
    return items.map((r) => {
      const status = RESERVATION_STATUS[r.displayStatus];
      return (
        <tr key={r.id}>
          <td className="whitespace-nowrap px-3 py-2.5 font-mono text-gray-600">{r.orderId.slice(0, 8)}</td>
          <td className="px-3 py-2.5 text-gray-900">
            {r.trip ? `${r.trip.trainNo} ${r.trip.depName} → ${r.trip.arrName}` : '-'}
            <span className="ml-1.5 text-gray-400">
              {r.carNo}호차 {r.seatId}
            </span>
          </td>
          <td className="px-3 py-2.5">
            <span className={status.className}>
              {status.label}
            </span>
          </td>
          <td className="whitespace-nowrap px-3 py-2.5 font-semibold text-gray-900">
            {r.price.toLocaleString()}원
          </td>
          <td className="whitespace-nowrap px-3 py-2.5 text-gray-500">{formatDateTime(r.createdAt)}</td>
        </tr>
      );
    });
  })();

  return (
    <div>
      <table className="w-full text-tiny">
        <thead>
          <tr className="border-b border-gray-100">
            <Th>예매번호</Th>
            <Th>노선 · 좌석</Th>
            <Th>상태</Th>
            <Th>결제 금액</Th>
            <Th>예매 일시</Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50 font-semibold">{body}</tbody>
      </table>
      <MoreButton hasNextPage={hasNextPage} isFetching={isFetchingNextPage} onClick={() => fetchNextPage()} />
    </div>
  );
};

/* ── 포인트 테이블 ── */
const POINT_REASON_LABEL: Record<string, string> = {
  SEAT_CHANGE_REWARD: '좌석 변경 보상',
  ADMIN_ADJUST: '관리자 지급·차감',
};

const PointTable = ({ idx }: { idx: string }) => {
  const { items, isLoading, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useUserPoints(idx);

  const body = (() => {
    if (isLoading) return <StatusRow cols={4} text="불러오는 중..." />;
    if (isError) return <StatusRow cols={4} text="데이터를 불러오지 못했어요." className="text-red" />;
    if (items.length === 0) return <EmptyRow cols={4} />;
    return items.map((p) => {
      const isEarn = p.amount >= 0;
      return (
        <tr key={p.id}>
          <td className="whitespace-nowrap px-3 py-2.5 text-gray-500">{formatDateTime(p.createdAt)}</td>
          <td className="px-3 py-2.5">
            <span
              className={isEarn ? 'text-blue' : 'text-red'}
            >
              {isEarn ? '적립' : '차감'}
            </span>
          </td>
          <td className={`whitespace-nowrap px-3 py-2.5 font-semibold ${isEarn ? 'text-blue' : 'text-red'}`}>
            {isEarn ? '+' : ''}
            {p.amount.toLocaleString()}P
          </td>
          <td className="px-3 py-2.5 text-gray-600">
            {POINT_REASON_LABEL[p.reason] ?? p.reason}
            {p.memo && (
              <p className="mt-0.5 break-all text-tiny font-normal text-gray-400">{p.memo}</p>
            )}
          </td>
        </tr>
      );
    });
  })();

  return (
    <div>
      <table className="w-full text-tiny">
        <thead>
          <tr className="border-b border-gray-100">
            <Th>일시</Th>
            <Th>구분</Th>
            <Th>금액</Th>
            <Th>사유</Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50 font-semibold">{body}</tbody>
      </table>
      <MoreButton hasNextPage={hasNextPage} isFetching={isFetchingNextPage} onClick={() => fetchNextPage()} />
    </div>
  );
};

/* ── 게시글 테이블 ── */
const BOARD_TYPE_LABEL: Record<string, string> = {
  notice: '공지',
  event: '이벤트',
  free: '자유게시판',
  review: '여행 후기',
};

const PostTable = ({ idx }: { idx: string }) => {
  const { items, isLoading, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useUserBoards(idx);

  const body = (() => {
    if (isLoading) return <StatusRow cols={4} text="불러오는 중..." />;
    if (isError) return <StatusRow cols={4} text="데이터를 불러오지 못했어요." className="text-red" />;
    if (items.length === 0) return <EmptyRow cols={4} />;
    return items.map((b) => (
      <tr key={b.id}>
        <td className="px-3 py-2.5 font-semibold text-gray-900">{b.title}</td>
        <td className="whitespace-nowrap px-3 py-2.5 text-gray-600">{BOARD_TYPE_LABEL[b.type] ?? b.type}</td>
        <td className="whitespace-nowrap px-3 py-2.5 text-gray-500">{formatDateTime(b.createdAt)}</td>
        <td className="px-3 py-2.5">
          <span
            className={b.isHidden ? 'text-red' : 'text-green'}
          >
            {b.isHidden ? '숨김' : '공개'}
          </span>
        </td>
      </tr>
    ));
  })();

  return (
    <div>
      <table className="w-full text-tiny">
        <thead>
          <tr className="border-b border-gray-100">
            <Th>제목</Th>
            <Th>카테고리</Th>
            <Th>작성일</Th>
            <Th>상태</Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50 font-semibold">{body}</tbody>
      </table>
      <MoreButton hasNextPage={hasNextPage} isFetching={isFetchingNextPage} onClick={() => fetchNextPage()} />
    </div>
  );
};

/* ── 신고 테이블 ── */
const REPORT_REASON_LABEL: Record<string, string> = {
  spam: '스팸',
  abuse: '욕설·비방',
  obscene: '음란물',
  etc: '기타',
};

const REPORT_TARGET_LABEL: Record<string, string> = {
  user: '회원',
  board: '게시글',
  review: '후기',
  comment: '댓글',
};

const REPORT_STATUS: Record<string, { label: string; className: string }> = {
  RECEIVED: { label: '접수', className: 'text-red' },
  REVIEWING: { label: '검토 중', className: 'text-yellow-600' },
  RESOLVED: { label: '처리 완료', className: 'text-green' },
  REJECTED: { label: '반려', className: 'text-gray-400' },
};

const ReportTable = ({ idx }: { idx: string }) => {
  const { items, isLoading, isError, canRead, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useUserReports(idx);

  const body = (() => {
    if (!canRead) return <StatusRow cols={4} text="신고 조회 권한이 없어요." />;
    if (isLoading) return <StatusRow cols={4} text="불러오는 중..." />;
    if (isError) return <StatusRow cols={4} text="데이터를 불러오지 못했어요." className="text-red" />;
    if (items.length === 0) return <EmptyRow cols={4} />;
    return items.map((r) => {
      const status = REPORT_STATUS[r.status] ?? { label: r.status, className: 'text-gray-400' };
      return (
        <tr key={r.id}>
          <td className="px-3 py-2.5 font-semibold text-gray-900">
            {REPORT_REASON_LABEL[r.reasonCode] ?? r.reasonCode}
            {r.detail && <p className="mt-0.5 text-tiny font-normal text-gray-400">{r.detail}</p>}
          </td>
          <td className="whitespace-nowrap px-3 py-2.5 text-gray-600">
            {REPORT_TARGET_LABEL[r.targetType] ?? r.targetType}
            {r.targetType !== 'user' && <span className="ml-1 text-gray-400">#{r.targetId}</span>}
          </td>
          <td className="px-3 py-2.5">
            <span className={status.className}>
              {status.label}
            </span>
          </td>
          <td className="whitespace-nowrap px-3 py-2.5 text-gray-500">{formatDateTime(r.createdAt)}</td>
        </tr>
      );
    });
  })();

  return (
    <div>
      <table className="w-full text-tiny">
        <thead>
          <tr className="border-b border-gray-100">
            <Th>신고 유형</Th>
            <Th>대상</Th>
            <Th>처리 상태</Th>
            <Th>신고 일시</Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50 font-semibold">{body}</tbody>
      </table>
      <MoreButton hasNextPage={hasNextPage} isFetching={isFetchingNextPage} onClick={() => fetchNextPage()} />
    </div>
  );
};

/* ── 어드민 작업 (감사 로그 타임라인) ── */
const ACTION_LABEL: Record<string, string> = {
  'user.view_full': '개인정보 원문 보기',
  'user.suspend': '정지',
  'user.unsuspend': '정지 해제',
  'user.force_logout': '강제 로그아웃',
  'user.membership_update': '멤버십 변경',
  'user.point_adjust': '포인트 지급·차감',
  'admin.assign': '어드민 지정',
  'admin.remove': '어드민 해제',
  'admin.role_change': '어드민 역할 변경',
};

const VIEW_FULL_FIELD_LABEL: Record<string, string> = {
  name: '이름',
  email: '이메일',
  phone: '휴대폰',
};

// 감사 로그 1건 → 타임라인 표시값 (제목 · 보조 설명 · 점 색)
const toTimelineEntry = (log: AdminAuditLogItem) => {
  const after = (log.after ?? {}) as Record<string, unknown>;
  const reasonText = log.reason ? `사유: ${log.reason}` : '';

  switch (log.action) {
    case 'user.view_full': {
      const field = VIEW_FULL_FIELD_LABEL[after.field as string];
      return { title: '개인정보 원문 보기', desc: field ? `항목: ${field}` : '', dot: 'bg-yellow-500' };
    }
    case 'user.point_adjust': {
      const amount = Number(after.amount ?? 0);
      return {
        title: amount >= 0
          ? `포인트 지급 +${amount.toLocaleString()}P`
          : `포인트 차감 ${amount.toLocaleString()}P`,
        desc: reasonText,
        dot: 'bg-blue',
      };
    }
    case 'user.unsuspend':
      return { title: '정지 해제', desc: reasonText, dot: 'bg-green' };
    case 'user.suspend': {
      // 정지 처리 시각 ~ 종료일시
      const until = after.suspendedUntil
        ? suspendUntilLabel(after.suspendedUntil as string, formatDateTime)
        : '무기한';
      const period = `${formatDateTime(log.createdAt)} ~ ${until}`;
      return {
        title: '정지',
        desc: reasonText ? `${period} · ${reasonText}` : period,
        dot: 'bg-red',
      };
    }
    case 'user.force_logout':
      return { title: '강제 로그아웃', desc: '리프레시 토큰 무효화', dot: 'bg-gray-400' };
    default:
      return { title: ACTION_LABEL[log.action] ?? log.action, desc: reasonText, dot: 'bg-gray-400' };
  }
};

const AdminActionTab = ({ idx }: { idx: string }) => {
  const { items, isLoading, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useUserAuditLogs(idx);

  if (isLoading) return <p className="py-8 text-center text-tiny text-gray-400">불러오는 중...</p>;
  if (isError) return <p className="py-8 text-center text-tiny text-red">데이터를 불러오지 못했어요.</p>;
  if (items.length === 0) return <p className="py-8 text-center text-tiny text-gray-400">이력이 없어요.</p>;

  return (
    <div>
      <ul className="relative pt-2">
        {/* 세로 타임라인 선 */}
        <span className="absolute bottom-0 left-[4px] top-3 w-px bg-gray-200" />
        {items.map((log) => {
          const entry = toTimelineEntry(log);
          return (
            <li key={log.id} className="relative pb-5 pl-6">
              <span className={`absolute left-0 top-[5px] h-[9px] w-[9px] rounded-full ${entry.dot}`} />
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-base font-bold text-gray-900">{entry.title}</span>
                {entry.desc && <span className="text-tiny text-gray-500">{entry.desc}</span>}
              </p>
              <p className="mt-1 text-tiny text-gray-400">
                {log.actorName || `관리자 #${log.actorIdx}`} · {formatDateTime(log.createdAt)}
              </p>
            </li>
          );
        })}
      </ul>

      <MoreButton hasNextPage={hasNextPage} isFetching={isFetchingNextPage} onClick={() => fetchNextPage()} />
    </div>
  );
};

/* ── 메인 컴포넌트 ── */
interface Props {
  idx: string;
}

const UserHistorySection = ({ idx }: Props) => {
  const [activeTab, setActiveTab] = useState<HistoryTab>('예매');

  const TABLE_MAP: Record<HistoryTab, React.ReactNode> = {
    예매: <ReservationTable idx={idx} />,
    포인트: <PointTable idx={idx} />,
    게시글: <PostTable idx={idx} />,
    신고: <ReportTable idx={idx} />,
    '어드민 작업': <AdminActionTab idx={idx} />,
  };

  return (
    <div className="rounded-lg border border-gray-100 bg-white p-4">
      <p className="mb-3 text-lg font-bold text-gray-900">이력</p>

      {/* 탭 */}
      <div className="mb-4 inline-flex gap-1 rounded-lg bg-gray-100 p-1">
        {TABS.map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`rounded-md px-4 py-2 text-[13px] font-medium transition-colors ${
              activeTab === tab
                ? 'bg-white text-gray-900 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* 콘텐츠 */}
      <div className="overflow-x-auto">
        {TABLE_MAP[activeTab]}
      </div>
    </div>
  );
};

export default UserHistorySection;
