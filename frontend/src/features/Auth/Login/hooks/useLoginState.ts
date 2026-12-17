import { backendClient, ACCESS_TOKEN_KEY } from '@/shared/api/backendClient';
import { isAxiosError } from 'axios';
import { LoadingStore, LoginMessageStore } from '../model/useLoginStore';
import { FieldValues } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';

export const useLoginState = () => {
  const { isLoading, setIsLoading } = LoadingStore();
  const { setMessage } = LoginMessageStore();
  const queryClient = useQueryClient();
  const onSubmit = async (data: FieldValues) => {
    try {
      setIsLoading(true);
      const { data: res } = await backendClient.post<{ accessToken: string }>(
        '/oauth/login',
        { email: data.email, password: data.password },
      );
      queryClient.clear();
      localStorage.setItem(ACCESS_TOKEN_KEY, res.accessToken);
      window.location.href = '/';
    } catch (e: unknown) {
      if (isAxiosError(e)) {
        const status = e.response?.status;
        const code = e.response?.data?.code;
        // 정지 안내 — 서버가 사유·종료일시를 담아 보낸 문구를 그대로 표시
        if (status === 403 && code === 'ACCOUNT_SUSPENDED')
          setMessage(
            e.response?.data?.message ||
              '정지된 계정입니다. 고객센터에 문의해 주세요.',
          );
        else if (status === 401)
          setMessage('이메일 또는 비밀번호가 올바르지 않습니다.');
        else {
          console.error('[Login] 오류:', e);
          setMessage('로그인 중 오류가 발생했습니다.');
        }
      }
    } finally {
      setIsLoading(false);
    }
  };
  return { onSubmit, isLoading };
};
