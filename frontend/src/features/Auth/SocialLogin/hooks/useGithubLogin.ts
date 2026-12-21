// @role: features
// @rule: 깃허브 OAuth 리다이렉트 로그인 (NestJS /oauth/github/login)
import { GITHUB_AUTH_URL, REDIRECT_URI } from '@/shared/Social/GithubConfig';
import { backendClient, ACCESS_TOKEN_KEY } from '@/shared/api/backendClient';
import { useEffect, useRef } from 'react';
import { isSuspendedError } from '@/shared/api/suspension';

export const useGithubLogin = () => {
  const onClick = () => {
    window.location.href = GITHUB_AUTH_URL;
  };
  return { onClick };
};

export const useGithubRedirect = () => {
  const called = useRef(false);
  useEffect(() => {
    if (called.current) return;
    called.current = true;
    const run = async () => {
      const code = new URL(window.location.href).searchParams.get('code');
      if (!code) return;
      try {
        const { data } = await backendClient.post<{ accessToken: string }>(
          '/oauth/github/login',
          { code, redirectUri: REDIRECT_URI },
        );
        localStorage.removeItem('REACT_QUERY_OFFLINE_CACHE');
        localStorage.setItem(ACCESS_TOKEN_KEY, data.accessToken);
        window.location.href = '/';
      } catch (e) {
        // 정지 계정은 backendClient 가 안내 문구와 함께 로그인 화면으로 보냄 — 덮어쓰지 않음
        if (isSuspendedError(e)) return;
        console.error('[GithubLogin] 오류:', e);
        window.location.href = '/auth/login';
      }
    };
    run();
  }, []);
};
