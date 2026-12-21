import type { ThrottlerModuleOptions } from "@nestjs/throttler";
import type { AuthUser } from "../auth/interfaces/auth-user.interface";

/**
 * 신고 접수 횟수 제한 — 로그인 회원 기준 (JwtAuthGuard 가 먼저 돌아 req.user 가 있다).
 * 메모리 저장소라 서버 인스턴스마다 따로 센다.
 */
export const reportThrottleOptions: ThrottlerModuleOptions = {
  throttlers: [
    { name: "minute", ttl: 60_000, limit: 5 },
    { name: "hour", ttl: 60 * 60_000, limit: 30 },
  ],
  errorMessage: "신고가 너무 잦습니다. 잠시 후 다시 시도해 주세요.",
  getTracker: (req: Record<string, unknown>) => {
    const user = req.user as AuthUser | undefined;
    return user ? `user:${user.idx}` : `ip:${String(req.ip)}`;
  },
};
