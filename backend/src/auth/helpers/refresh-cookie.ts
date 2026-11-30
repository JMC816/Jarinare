import type { Response } from "express";

export const REFRESH_TOKEN_COOKIE = "refresh_token";

/** 리프레시 토큰을 httpOnly 쿠키로 저장 — 일반·소셜 로그인 공용 */
export function setRefreshCookie(res: Response, token: string, expiresDays: number): void {
  res.cookie(REFRESH_TOKEN_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    maxAge: expiresDays * 24 * 60 * 60 * 1000,
    path: "/",
  });
}

export function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_TOKEN_COOKIE, { path: "/" });
}
