/**
 * @role: widgets/ui — 신고 내역 상세 팝업 (신고 전체 내용 + 신고당한 사람)
 * @rule: 렌더링만 담당
 */
import { useEffect } from 'react';
import {
  isIndefiniteSuspension,
  suspendReasonLabel,
} from '@/shared/lib/suspensionLabel';

export interface ReportDetailModalReport {
  reasonLabel: string;
  detail: string | null;
  status: string;
  reporterName: string;
  reporterIdx: string;
  createdAt: string;
  handledAt: string | null;
}

export interface ReportDetailModalAuthor {
  idx: string;
  name: string;
  reportCount: number;
  suspendCount: number;
  suspension: { until: string; reason: string | null } | null;
}

interface ReportDetailModalProps {
  report: ReportDetailModalReport;
  /** 대상이 삭제돼 작성자를 알 수 없으면 null */
  author: ReportDetailModalAuthor | null;
  onClose: () => void;
}

const STATUS_LABEL: Record<string, string> = {
  RECEIVED: '접수',
  REVIEWING: '검토 중',
  RESOLVED: '처리(숨김)',
  REJECTED: '반려',
};

const pad = (n: number) => String(n).padStart(2, '0');
const formatDateTime = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-3 text-base">
      <span className="w-20 shrink-0 text-gray-400">{label}</span>
      <div className="min-w-0 flex-1 text-gray-700">{children}</div>
    </div>
  );
}

export const ReportDetailModal = ({
  report,
  author,
  onClose,
}: ReportDetailModalProps) => {
  // ESC 로 닫기
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 text-lg font-semibold text-gray-900">
          신고 상세 내역
        </h2>

        {/* 신고 상세 내역 */}
        <div className="flex flex-col gap-2 rounded-lg bg-gray-50 p-4">
          <Row label="사유">
            <span className="font-bold">{report.reasonLabel}</span>
            <span className="ml-2 text-sm text-gray-400">
              {STATUS_LABEL[report.status] ?? report.status}
            </span>
          </Row>
          <Row label="내용">
            {report.detail ? (
              <p className="whitespace-pre-wrap break-all">{report.detail}</p>
            ) : (
              <span className="text-gray-400">작성한 내용 없음</span>
            )}
          </Row>
          <Row label="신고자">
            {report.reporterName} · [{report.reporterIdx}]
          </Row>
          <Row label="신고일시">{formatDateTime(report.createdAt)}</Row>
          {report.handledAt && (
            <Row label="처리일시">{formatDateTime(report.handledAt)}</Row>
          )}
        </div>

        {/* 신고당한 사람 */}
        <div className="mt-5">
          <h3 className="mb-2 text-base font-semibold text-gray-800">
            신고당한 사람
          </h3>
          {!author ? (
            <p className="text-base text-gray-400">
              삭제된 대상이라 신고당한 사람을 확인할 수 없습니다.
            </p>
          ) : (
            <>
              <div className="flex flex-col gap-2 rounded-lg bg-gray-50 p-4">
                <Row label="이름">
                  <span className="font-bold">{author.name}</span>
                </Row>
                <Row label="회원번호">{author.idx}</Row>
                <Row label="이력">
                  신고 {author.reportCount}건 · 정지 {author.suspendCount}회
                </Row>
                {author.suspension && (
                  <Row label="상태">
                    <span className="text-red">
                      {isIndefiniteSuspension(author.suspension.until)
                        ? '무기한 정지 중'
                        : `정지 중 — ${formatDateTime(author.suspension.until)}까지`}
                      {author.suspension.reason
                        ? ` (사유: ${suspendReasonLabel(author.suspension.reason)})`
                        : ''}
                    </span>
                  </Row>
                )}
              </div>
            </>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-md border border-gray-200 px-4 py-2 text-base text-gray-600 hover:bg-gray-50"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
};
