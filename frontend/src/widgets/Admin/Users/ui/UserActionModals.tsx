/**
 * @role: widgets/ui — 회원 액션 모달 (정지·해제·강제로그아웃·포인트조정)
 * @rule: 렌더링만 담당
 */
import { useState } from 'react';

interface OverlayProps {
  onClose: () => void;
  children: React.ReactNode;
}

const Overlay = ({ onClose, children }: OverlayProps) => (
  <div
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
    onClick={onClose}
  >
    <div
      className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>
  </div>
);

/* ───────────── 정지 모달 ───────────── */
/** datetime-local 입력용 현재 시각 (YYYY-MM-DDTHH:mm, 로컬 시간) */
const toLocalInputValue = (d: Date) =>
  new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

interface SuspendModalProps {
  onClose: () => void;
  onConfirm: (until: string, reason: string) => void;
  isPending: boolean;
  errorMessage?: string;
}

export const SuspendModal = ({
  onClose,
  onConfirm,
  isPending,
  errorMessage,
}: SuspendModalProps) => {
  const [until, setUntil] = useState('');
  const [reason, setReason] = useState('');

  const isPast = !!until && new Date(until).getTime() <= Date.now();

  const handleSubmit = () => {
    if (!until || isPast || !reason.trim()) return;
    onConfirm(new Date(until).toISOString(), reason.trim());
  };

  return (
    <Overlay onClose={onClose}>
      <h2 className="mb-4 text-base font-semibold text-gray-900">회원 정지</h2>
      <div className="flex flex-col gap-3">
        <div>
          <label className="mb-1 block text-xs text-gray-500">정지 종료일시</label>
          <input
            type="datetime-local"
            value={until}
            min={toLocalInputValue(new Date())}
            onChange={(e) => setUntil(e.target.value)}
            className="w-full rounded-md border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-red"
          />
          {isPast && (
            <p className="mt-1 text-xs text-red">정지 종료일시는 현재 이후여야 해요.</p>
          )}
        </div>
        <div>
          <label className="mb-1 block text-xs text-gray-500">정지 사유</label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            placeholder="정지 사유를 입력하세요"
            className="w-full resize-none rounded-md border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-red"
          />
        </div>
        {errorMessage && <p className="text-xs text-red">{errorMessage}</p>}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <button
          onClick={onClose}
          className="rounded-md border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50"
        >
          취소
        </button>
        <button
          onClick={handleSubmit}
          disabled={isPending || !until || isPast || !reason.trim()}
          className="rounded-md bg-red px-4 py-2 text-sm font-medium text-white hover:bg-red/90 disabled:opacity-50"
        >
          {isPending ? '처리 중...' : '정지'}
        </button>
      </div>
    </Overlay>
  );
};

/* ───────────── 정지 해제 모달 ───────────── */
interface UnsuspendModalProps {
  onClose: () => void;
  onConfirm: () => void;
  isPending: boolean;
  errorMessage?: string;
}

export const UnsuspendModal = ({
  onClose,
  onConfirm,
  isPending,
  errorMessage,
}: UnsuspendModalProps) => (
  <Overlay onClose={onClose}>
    <h2 className="mb-2 text-base font-semibold text-gray-900">정지 해제</h2>
    <p className="mb-5 text-sm text-gray-500">이 회원의 정지를 해제할까요?</p>
    {errorMessage && <p className="mb-3 text-xs text-red">{errorMessage}</p>}
    <div className="flex justify-end gap-2">
      <button
        onClick={onClose}
        className="rounded-md border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50"
      >
        취소
      </button>
      <button
        onClick={onConfirm}
        disabled={isPending}
        className="rounded-md bg-green px-4 py-2 text-sm font-medium text-white hover:bg-green/90 disabled:opacity-50"
      >
        {isPending ? '처리 중...' : '해제'}
      </button>
    </div>
  </Overlay>
);

/* ───────────── 강제 로그아웃 모달 ───────────── */
interface ForceLogoutModalProps {
  onClose: () => void;
  onConfirm: () => void;
  isPending: boolean;
  errorMessage?: string;
}

export const ForceLogoutModal = ({
  onClose,
  onConfirm,
  isPending,
  errorMessage,
}: ForceLogoutModalProps) => (
  <Overlay onClose={onClose}>
    <h2 className="mb-2 text-base font-semibold text-gray-900">강제 로그아웃</h2>
    <p className="mb-5 text-sm text-gray-500">
      이 회원을 로그아웃시킬까요? 다음 요청부터 바로 차단되고, 다시 로그인해야 해요.
    </p>
    {errorMessage && <p className="mb-3 text-xs text-red">{errorMessage}</p>}
    <div className="flex justify-end gap-2">
      <button
        onClick={onClose}
        className="rounded-md border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50"
      >
        취소
      </button>
      <button
        onClick={onConfirm}
        disabled={isPending}
        className="rounded-md bg-gray-800 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-50"
      >
        {isPending ? '처리 중...' : '강제 로그아웃'}
      </button>
    </div>
  </Overlay>
);

/* ───────────── 포인트 조정 모달 ───────────── */
interface PointAdjustModalProps {
  onClose: () => void;
  onConfirm: (amount: number, reason: string) => void;
  isPending: boolean;
  errorMessage?: string;
}

export const PointAdjustModal = ({
  onClose,
  onConfirm,
  isPending,
  errorMessage,
}: PointAdjustModalProps) => {
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');

  const parsed = parseInt(amount, 10);
  const isValid = !Number.isNaN(parsed) && parsed !== 0 && reason.trim().length > 0;

  const handleSubmit = () => {
    if (!isValid) return;
    onConfirm(parsed, reason.trim());
  };

  return (
    <Overlay onClose={onClose}>
      <h2 className="mb-4 text-base font-semibold text-gray-900">포인트 조정</h2>
      <div className="flex flex-col gap-3">
        <div>
          <label className="mb-1 block text-xs text-gray-500">
            금액 (양수=지급, 음수=차감)
          </label>
          <input
            type="number"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="예: 1000 또는 -500"
            className="w-full rounded-md border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-blue"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs text-gray-500">사유</label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="예: 이벤트 보상"
            className="w-full rounded-md border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-blue"
          />
        </div>
        {errorMessage && <p className="text-xs text-red">{errorMessage}</p>}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <button
          onClick={onClose}
          className="rounded-md border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50"
        >
          취소
        </button>
        <button
          onClick={handleSubmit}
          disabled={isPending || !isValid}
          className="rounded-md bg-blue px-4 py-2 text-sm font-medium text-white hover:bg-blue/90 disabled:opacity-50"
        >
          {isPending ? '처리 중...' : '적용'}
        </button>
      </div>
    </Overlay>
  );
};
