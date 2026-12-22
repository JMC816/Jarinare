// @role: shared/api
// @rule: localStorage의 JWT 액세스 토큰을 Authorization 헤더에 자동 첨부, 401 시 쿠키 기반 자동 갱신
import axios from 'axios';
import {
  isSuspendedError,
  saveSuspendedMessage,
  suspendedMessageOf,
} from './suspension';
import { isPostHiddenError, leaveHiddenPost } from './postHidden';

export const ACCESS_TOKEN_KEY = 'access_token';

const BASE_URL = import.meta.env.VITE_APP_BACKEND_URL ?? 'http://localhost:3000';

/** /uploads/... 경로를 백엔드 절대 URL로 변환 */
export const toBackendImageUrl = (imageUrl: string | null | undefined): string | null => {
  if (!imageUrl) return null;
  if (imageUrl.startsWith('/uploads/')) return `${BASE_URL}${imageUrl}`;
  return imageUrl;
};

export const backendClient = axios.create({
  baseURL: BASE_URL,
  withCredentials: true, // httpOnly 쿠키(refresh_token) 자동 전송
});

backendClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(ACCESS_TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let isRefreshing = false;
let failedQueue: Array<{ resolve: (token: string) => void; reject: (err: unknown) => void }> = [];

const processQueue = (token: string | null, err: unknown = null) => {
  failedQueue.forEach(({ resolve, reject }) => (token ? resolve(token) : reject(err)));
  failedQueue = [];
};

backendClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;

    if (isSuspendedError(error)) {
      localStorage.removeItem(ACCESS_TOKEN_KEY);
      // 사용 중 정지 — 서버 문구(사유·종료일시)를 로그인 화면에 그대로 보여줌
      saveSuspendedMessage(suspendedMessageOf(error));
      const isAdmin = window.location.pathname.startsWith('/admin');
      window.location.href = isAdmin ? '/admin/login?suspended=1' : '/auth/login?suspended=1';
      return Promise.reject(error);
    }

    // 열어 둔 화면에서 숨긴 글에 대한 동작 — 안내 후 글에서 내보냄
    if (isPostHiddenError(error)) {
      leaveHiddenPost();
      return Promise.reject(error);
    }

    if (error.response?.status !== 401 || original._retry || original.url?.includes('/oauth/logout')) {
      return Promise.reject(error);
    }

    // 토큰이 없으면 이미 로그아웃 상태 — refresh 시도 없이 그냥 reject
    if (!localStorage.getItem(ACCESS_TOKEN_KEY)) {
      return Promise.reject(error);
    }

    if (isRefreshing) {
      return new Promise<string>((resolve, reject) => {
        failedQueue.push({ resolve, reject });
      }).then((token) => {
        original.headers.Authorization = `Bearer ${token}`;
        return backendClient(original);
      });
    }

    original._retry = true;
    isRefreshing = true;

    try {
      const { data } = await axios.post<{ accessToken: string }>(
        `${BASE_URL}/oauth/refresh`,
        {},
        { withCredentials: true },
      );

      localStorage.setItem(ACCESS_TOKEN_KEY, data.accessToken);

      processQueue(data.accessToken);
      original.headers.Authorization = `Bearer ${data.accessToken}`;
      return backendClient(original);
    } catch (refreshError) {
      processQueue(null, refreshError);
      localStorage.removeItem(ACCESS_TOKEN_KEY);
      // 어드민 경로면 어드민 로그인으로, 정지 계정이면 안내 쿼리 추가
      const loginPath = window.location.pathname.startsWith('/admin') ? '/admin/login' : '/auth/login';
      const suspended =
        axios.isAxiosError(refreshError) &&
        refreshError.response?.data?.code === 'ACCOUNT_SUSPENDED';
      if (suspended) saveSuspendedMessage(suspendedMessageOf(refreshError));
      // 이미 로그인 페이지면 재리다이렉트 금지 (무한 루프 방지)
      if (window.location.pathname !== loginPath) {
        window.location.href = suspended ? `${loginPath}?suspended=1` : loginPath;
      }
      return Promise.reject(refreshError);
    } finally {
      isRefreshing = false;
    }
  },
);
