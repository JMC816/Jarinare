// @role: shared/lib
// @rule: 정지 정보 표시값 — 서버가 내부 값으로 저장하는 사유·종료일시를 읽을 수 있는 말로 바꾼다

/** 관리자 비활성화가 정지 사유로 저장하는 값 (backend ADMIN_DEACTIVATED_REASON 과 같음) */
export const ADMIN_DEACTIVATED_REASON = 'admin_deactivated';

/** 이 시각 이후로 끝나는 정지는 "무기한" (비활성화는 2099-12-31 로 저장, backend INDEFINITE_FROM 과 같음) */
const INDEFINITE_FROM = new Date('2099-01-01T00:00:00Z').getTime();

/** 화면에 보여줄 정지 사유 — 관리자 비활성화는 "관리자 비활성화", 나머지는 입력한 사유 그대로 */
export const suspendReasonLabel = (reason: string): string =>
  reason === ADMIN_DEACTIVATED_REASON ? '관리자 비활성화' : reason;

/** 끝나는 날이 없는 정지인지 (종료일시가 2099년 이후) */
export const isIndefiniteSuspension = (until: string | Date): boolean =>
  new Date(until).getTime() >= INDEFINITE_FROM;

/** 화면에 보여줄 정지 종료일시 — 무기한이면 "무기한", 아니면 format 결과 */
export const suspendUntilLabel = (
  until: string | Date,
  format: (until: string) => string,
): string =>
  isIndefiniteSuspension(until)
    ? '무기한'
    : format(new Date(until).toISOString());
