import { useState } from 'react';
import type { ReportReasonCode, ReportTargetType } from '@/features/Board/api/reportApi';
import { useReport } from '@/features/Board/hooks/useReport';

const REASON_OPTIONS: { code: ReportReasonCode; label: string }[] = [
  { code: 'spam',    label: '스팸·홍보' },
  { code: 'abuse',   label: '욕설·비방' },
  { code: 'obscene', label: '음란물' },
  { code: 'etc',     label: '기타' },
];

/** 백엔드 CreateReportDto.detail @MaxLength(500) 과 동일 */
const MAX_DETAIL = 500;

interface Props {
  targetType: ReportTargetType;
  targetId: number;
  onClose: () => void;
}

const ReportModal = ({ targetType, targetId, onClose }: Props) => {
  const { submit, submitting, submitted, error } = useReport();
  const [reasonCode, setReasonCode] = useState<ReportReasonCode | ''>('');
  const [detail, setDetail] = useState('');

  const handleSubmit = async () => {
    if (!reasonCode) return;
    await submit(targetType, targetId, reasonCode, detail.trim() || undefined);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div
        className="w-[320px] rounded-xl bg-white p-6 shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        {submitted ? (
          <>
            <p className="text-center text-base font-bold text-gray-900">신고가 접수되었습니다.</p>
            <button
              onClick={onClose}
              className="mt-5 w-full rounded-lg bg-gray-100 py-3 text-sm font-semibold text-gray-600 hover:bg-gray-200"
            >
              확인
            </button>
          </>
        ) : (
          <>
            <h2 className="mb-4 text-base font-bold text-gray-900">신고 사유를 선택해주세요</h2>
            <div className="mb-3 flex flex-col gap-2">
              {REASON_OPTIONS.map(opt => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setReasonCode(opt.code)}
                  className={`rounded-sm border px-4 py-2.5 text-left text-sm font-semibold transition-colors ${
                    reasonCode === opt.code
                      ? 'border-blue bg-lightBlue text-blue'
                      : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {reasonCode && (
              <div className="mb-3">
                <textarea
                  value={detail}
                  onChange={(e) =>
                    setDetail(e.target.value.slice(0, MAX_DETAIL))
                  }
                  placeholder={`신고 내용을 입력해주세요 (선택, 최대 ${MAX_DETAIL}자)`}
                  maxLength={MAX_DETAIL}
                  rows={3}
                  className="w-full resize-none rounded-sm border border-gray-200 bg-gray-50 px-3 py-2 text-sm focus:border-blue focus:outline-none"
                />
                <div className="mt-1 flex justify-between text-xs text-gray-400">
                  <span>최대 {MAX_DETAIL}자까지 작성할 수 있습니다.</span>
                  <span
                    className={detail.length >= MAX_DETAIL ? 'text-red' : ''}
                  >
                    {detail.length}/{MAX_DETAIL}
                  </span>
                </div>
              </div>
            )}
            {error && <p className="mb-2 text-xs text-red">{error}</p>}
            <div className="flex gap-2">
              <button
                onClick={onClose}
                className="flex-1 rounded-md bg-gray-100 py-3 text-sm font-semibold text-gray-600 hover:bg-gray-200"
              >
                취소
              </button>
              <button
                onClick={handleSubmit}
                disabled={!reasonCode || submitting}
                className="flex-1 rounded-md bg-red/90 py-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {submitting ? '신고 중...' : '신고하기'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default ReportModal;
