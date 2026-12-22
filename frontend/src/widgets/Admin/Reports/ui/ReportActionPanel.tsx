/**
 * @role: widgets — 신고 대상 처리 영역 (숨김·반려 / 처리 내역·되돌리기)
 * @rule: 서버 호출은 onSubmit 으로 위임, 화면 상태(확인 단계·메모·정지 기간)만 가짐
 */
import { useEffect, useState } from 'react';
import { isIndefiniteSuspension } from '@/shared/lib/suspensionLabel';
import {
  MAX_MEMO_LENGTH,
  MAX_SUSPEND_MEMO_LENGTH,
  type ReportDecision,
  type ReportedTargetDetail,
} from '@/features/Admin/Reports/api/adminReportsApi';

const SUSPEND_DAYS = [1, 3, 7, 30] as const;
const DAY_MS = 24 * 60 * 60 * 1000;

const pad = (n: number) => String(n).padStart(2, '0');
const formatDateTime = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

interface Props {
  detail: ReportedTargetDetail;
  /** '게시글' | '댓글' */
  label: string;
  canResolve: boolean;
  canSuspend: boolean;
  /** 화면에 보이는 대상과 detail 이 일치하고 처리 중이 아닐 때 */
  ready: boolean;
  isPending: boolean;
  errorMessage?: string;
  /** 성공하면 true */
  onSubmit: (
    decision: ReportDecision,
    memo: string,
    suspendUntil?: string,
  ) => Promise<boolean>;
}

export function ReportActionPanel({
  detail,
  label,
  canResolve,
  canSuspend,
  ready,
  isPending,
  errorMessage,
  onSubmit,
}: Props) {
  const [decision, setDecision] = useState<ReportDecision | null>(null);
  const [memo, setMemo] = useState('');
  const [suspend, setSuspend] = useState(false);
  const [suspendDays, setSuspendDays] = useState<number>(7);

  // 다른 대상을 고르면 확인 단계 초기화
  useEffect(() => {
    setDecision(null);
  }, [detail.kind, detail.targetId]);

  const open = (next: ReportDecision) => {
    setDecision(next);
    setMemo('');
    setSuspend(false);
    setSuspendDays(7);
  };

  const last = detail.lastHandling;
  const pending = detail.pendingCount;
  const canRevert = canResolve && pending === 0 && !!last;
  const lastHidden = last?.action === 'hide';
  // 숨김 해제 가능 여부는 서버가 판단 — 마지막 처리가 반려여도 이전 숨김이 있으면 true,
  // 게시판 관리로만 숨긴 글이면 false
  const canUnhide = detail.canUnhide;
  const withSuspend = decision === 'hide' && suspend;
  const maxMemo = withSuspend ? MAX_SUSPEND_MEMO_LENGTH : MAX_MEMO_LENGTH;
  const trimmed = memo.trim();
  const memoValid = trimmed.length > 0 && trimmed.length <= maxMemo;

  const submit = async () => {
    if (!decision || !memoValid) return;
    const until = withSuspend
      ? new Date(Date.now() + suspendDays * DAY_MS).toISOString()
      : undefined;
    if (await onSubmit(decision, trimmed, until)) setDecision(null);
  };

  const question = (() => {
    switch (decision) {
      case 'hide':
        return `${label}을 숨기고 미처리 신고 ${pending}건을 처리 완료할까요?`;
      case 'reject':
        return `미처리 신고 ${pending}건을 반려할까요?`;
      case 'unhide':
        return `숨김을 해제할까요? 숨김 처리했던 신고는 반려로 바뀝니다.`;
      case 'reopen':
        return `마지막 처리를 취소하고 신고 ${last?.count ?? 0}건을 미처리로 되돌릴까요?${
          lastHidden ? ` 숨긴 ${label}도 다시 보이게 됩니다.` : ''
        }`;
      default:
        return '';
    }
  })();

  const memoPlaceholder: Record<ReportDecision, string> = {
    hide: '숨기는 이유를 적어 주세요 (예: 홍보성 게시글 확인)',
    reject: '반려하는 이유를 적어 주세요 (예: 신고 사유에 해당하지 않음)',
    unhide: '숨김을 해제하는 이유를 적어 주세요',
    reopen: '다시 검토하는 이유를 적어 주세요',
  };

  return (
    <>
      {/* 처리 내역 — 마지막 처리 */}
      {last && (
        <div className="mb-4 rounded-lg border border-gray-100 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-base font-semibold text-gray-800">
              처리 내역{' '}
              <span
                className={`ml-1 rounded px-1.5 py-0.5 text-xs font-semibold ${
                  lastHidden
                    ? 'bg-red/10 text-red'
                    : 'bg-gray-100 text-gray-500'
                }`}
              >
                {lastHidden ? '숨김 처리' : '반려'}
              </span>
            </span>
            <span className="text-tiny text-gray-400">
              신고 {last.count}건 · {formatDateTime(last.handledAt)}
            </span>
          </div>
          <dl className="grid grid-cols-[72px_1fr] gap-y-1 text-sm">
            <dt className="text-gray-400">처리 메모</dt>
            <dd className="whitespace-pre-line text-gray-700">
              {last.memo || <span className="text-gray-400">(메모 없음)</span>}
            </dd>
            <dt className="text-gray-400">처리자</dt>
            <dd className="text-gray-700">
              {last.handlerName ?? '-'}
              {last.handlerIdx && (
                <span className="text-gray-400"> · [{last.handlerIdx}]</span>
              )}
            </dd>
          </dl>
          {canRevert && !decision && (
            <div className="mt-3 flex gap-2">
              {canUnhide && (
                <button
                  onClick={() => open('unhide')}
                  disabled={!ready}
                  className="rounded-md bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-600 hover:bg-gray-200 disabled:opacity-40"
                >
                  숨김 해제
                </button>
              )}
              <button
                onClick={() => open('reopen')}
                disabled={!ready}
                className="rounded-md bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-600 hover:bg-gray-200 disabled:opacity-40"
              >
                다시 검토
              </button>
            </div>
          )}
        </div>
      )}

      {/* 확인 단계 — 메모 필수 */}
      {canResolve && decision && (
        <div className="flex flex-col gap-3 rounded-md bg-gray-50 px-4 py-3">
          <p className="text-base font-semibold text-gray-700">{question}</p>

          <div>
            <textarea
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder={memoPlaceholder[decision]}
              rows={2}
              maxLength={MAX_MEMO_LENGTH}
              disabled={isPending}
              className="w-full resize-none rounded-md border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 outline-none focus:border-blue"
            />
            <p
              className={`text-right text-xs ${
                trimmed.length > maxMemo ? 'text-red' : 'text-gray-400'
              }`}
            >
              {trimmed.length}/{maxMemo}
              {withSuspend && ' (정지 사유로도 쓰여요)'}
            </p>
          </div>

          {/* 작성자 정지 — 회원 관리의 정지와 같은 처리 */}
          {decision === 'hide' && canSuspend && detail.author && (
            <div className="rounded-md border border-gray-200 bg-white px-3 py-2">
              <label className="flex items-center gap-2 text-sm font-semibold text-gray-700">
                <input
                  type="checkbox"
                  checked={suspend}
                  onChange={(e) => setSuspend(e.target.checked)}
                  disabled={isPending}
                />
                작성자도 정지하기
                <span className="font-normal text-gray-400">
                  ({detail.author.name} · [{detail.author.idx}])
                </span>
              </label>
              {suspend && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {SUSPEND_DAYS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setSuspendDays(d)}
                      disabled={isPending}
                      className={`rounded-sm border px-3 py-1 text-sm font-semibold ${
                        suspendDays === d
                          ? 'border-blue bg-lightBlue text-blue'
                          : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      {d}일
                    </button>
                  ))}
                  <span className="text-xs text-gray-400">
                    ~{' '}
                    {formatDateTime(
                      new Date(Date.now() + suspendDays * DAY_MS).toISOString(),
                    )}
                  </span>
                </div>
              )}
              {suspend && detail.author.suspension && (
                <p className="mt-2 text-xs text-red">
                  {isIndefiniteSuspension(detail.author.suspension.until)
                    ? '이미 무기한 정지 중이에요.'
                    : `이미 ${formatDateTime(detail.author.suspension.until)}까지 정지 중이에요.`}{' '}
                  확인하면 종료일시가 새 기간으로 바뀝니다.
                </p>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              onClick={() => setDecision(null)}
              disabled={isPending}
              className="rounded-md bg-gray-200 px-4 py-2 text-sm font-bold text-gray-600 hover:bg-gray-300 disabled:opacity-50"
            >
              취소
            </button>
            <button
              onClick={submit}
              disabled={isPending || !memoValid || !ready}
              className={`rounded-md px-4 py-2 text-sm font-bold text-white hover:opacity-90 disabled:opacity-50 ${
                decision === 'hide' ? 'bg-red' : 'bg-gray-700'
              }`}
            >
              {isPending ? '처리 중...' : withSuspend ? '숨기고 정지' : '확인'}
            </button>
          </div>
        </div>
      )}

      {/* 처리 버튼 */}
      {canResolve && !decision && pending > 0 && (
        <div className="flex gap-3">
          <button
            onClick={() => open('hide')}
            disabled={!ready || detail.isDeleted}
            className="flex-[3] rounded-md bg-red py-3 text-base font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {label} 숨기기
          </button>
          <button
            onClick={() => open('reject')}
            disabled={!ready}
            className="flex-[2] rounded-md bg-gray-100 py-3 text-base font-bold text-gray-500 transition-colors hover:bg-gray-200 disabled:opacity-40"
          >
            반려 (문제 없음)
          </button>
        </div>
      )}
      {pending === 0 && !last && (
        <p className="mt-2 text-sm text-gray-400">처리할 신고가 없습니다.</p>
      )}
      {errorMessage && <p className="mt-2 text-sm text-red">{errorMessage}</p>}
    </>
  );
}
