// @role: shared/api
// @rule: 정지 안내 문구를 로그인 화면까지 전달 — 서버가 보낸 사유·종료일시 문구를 그대로 쓴다
import { isAxiosError } from 'axios';

const SUSPENDED_MESSAGE_KEY = 'suspended_message';
export const DEFAULT_SUSPENDED_MESSAGE =
  '정지된 계정입니다. 고객센터에 문의해 주세요.';

/** 403 ACCOUNT_SUSPENDED 응답인지 */
export const isSuspendedError = (e: unknown): boolean =>
  isAxiosError(e) &&
  e.response?.status === 403 &&
  e.response?.data?.code === 'ACCOUNT_SUSPENDED';

/** 서버 정지 안내 문구 — 없으면 기본 문구 */
export const suspendedMessageOf = (e: unknown): string =>
  (isAxiosError(e) && e.response?.data?.message) || DEFAULT_SUSPENDED_MESSAGE;

/** 로그인 화면으로 보내기 전에 문구 저장 (주소창에 사유를 싣지 않도록 sessionStorage 사용) */
export const saveSuspendedMessage = (message: string) => {
  sessionStorage.setItem(SUSPENDED_MESSAGE_KEY, message);
};

/** 꺼낸 문구 보관 — StrictMode 로 effect 가 두 번 돌아도 두 번째에 기본 문구로 덮이지 않게 */
let takenMessage: string | null = null;

/** 로그인 화면에서 꺼내 쓰고 저장소에서 지움 — 저장된 게 없으면 기본 문구 */
export const takeSuspendedMessage = (): string => {
  const message = sessionStorage.getItem(SUSPENDED_MESSAGE_KEY);
  if (message) {
    takenMessage = message;
    sessionStorage.removeItem(SUSPENDED_MESSAGE_KEY);
  }
  return takenMessage || DEFAULT_SUSPENDED_MESSAGE;
};
