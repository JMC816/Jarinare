jest.mock("axios", () => ({
  __esModule: true,
  default: { post: jest.fn(), get: jest.fn() },
  isAxiosError: jest.fn(() => false),
}));
jest.mock("jose", () => ({
  createRemoteJWKSet: jest.fn(() => "jwks"),
  jwtVerify: jest.fn(),
}));

import { ExecutionContext, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import axios from "axios";
import { jwtVerify } from "jose";
import { AdminUsersService } from "../admin-users/admin-users.service";
import { GithubController } from "../github/github.controller";
import { GithubService } from "../github/github.service";
import { GoogleController } from "../google/google.controller";
import { GoogleService } from "../google/google.service";
import { KakaoController } from "../kakao/kakao.controller";
import { KakaoService } from "../kakao/kakao.service";
import { AuthService, toSessionId } from "./auth.service";
import { JwtAuthGuard } from "./guards/jwt-auth.guard";

const EMAIL = "social@example.com";
const dto = { code: "code", redirectUri: "https://ok.example.com/callback" };

function contextWith(token: string): ExecutionContext {
  const request = { headers: { authorization: `Bearer ${token}` }, query: {} };
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

/** 외부 OAuth API·DB 만 대체하고 토큰 발급, 강제 로그아웃, 가드는 실제 코드를 사용 */
function setup() {
  const user: Record<string, unknown> = {
    idx: 7n, email: EMAIL, role: "user", adminRoleId: null, status: "active",
    suspendedUntil: null, suspendReason: null, refreshToken: null, refreshTokenExpiresAt: null,
  };
  const prisma = {
    user: {
      findUnique: jest.fn(() => Promise.resolve({ ...user })),
      update: jest.fn(({ data }: { data: object }) => Promise.resolve(Object.assign(user, data))),
    },
  } as never;
  const audit = { log: jest.fn() } as never;
  const config = { refreshTokenExpiresDays: 30, kakaoAllowedRedirectUris: [] } as never;
  const users = { ensureUser: jest.fn(() => Promise.resolve({ ...user })) } as never;
  const jwt = new JwtService({ secret: "test-secret", signOptions: { expiresIn: "15m" } });
  const auth = new AuthService(prisma, jwt, config);

  return {
    user,
    jwt,
    controllers: {
      kakao: new KakaoController(new KakaoService(config, auth, users), config),
      google: new GoogleController(new GoogleService(config, auth, users), config),
      github: new GithubController(new GithubService(config, auth, users), config),
    },
    admin: new AdminUsersService(prisma, audit, { hasPermission: jest.fn() } as never),
    guard: new JwtAuthGuard(
      jwt, { getAllAndOverride: () => false } as never, prisma,
    ),
  };
}

describe.each(["kakao", "google", "github"] as const)("소셜 로그인 세션 — %s", (provider) => {
  beforeEach(() => {
    (axios.post as jest.Mock).mockResolvedValue({ data: { access_token: "AT", id_token: "IT" } });
    (axios.get as jest.Mock).mockResolvedValue({ data: { email: EMAIL, name: "소셜" } });
    (jwtVerify as unknown as jest.Mock).mockResolvedValue({ payload: { sub: "1", email: EMAIL } });
  });

  it("리프레시 토큰은 httpOnly 쿠키로만 내려주고, 액세스 토큰에는 sid 를 담는다", async () => {
    const { controllers, user, jwt } = setup();
    const res = { cookie: jest.fn() };
    const body = await controllers[provider].login(dto, res as never);

    expect(Object.keys(body)).toEqual(["accessToken"]);
    expect(user.refreshToken).toEqual(expect.any(String));
    expect(res.cookie).toHaveBeenCalledWith(
      "refresh_token",
      user.refreshToken,
      expect.objectContaining({ httpOnly: true, path: "/", maxAge: 30 * 24 * 60 * 60 * 1000 }),
    );
    expect(jwt.verify<{ sid?: string }>(body.accessToken).sid).toBe(
      toSessionId(user.refreshToken as string),
    );
  });

  it("정지 중인 회원은 토큰·쿠키 없이 403 ACCOUNT_SUSPENDED — 사유·종료일시 안내", async () => {
    const { controllers, user } = setup();
    Object.assign(user, { suspendedUntil: new Date("2099-01-01T00:00:00Z"), suspendReason: "욕설" });
    const res = { cookie: jest.fn() };
    const login = controllers[provider].login(dto, res as never);

    await expect(login).rejects.toMatchObject({ code: "ACCOUNT_SUSPENDED", status: 403 });
    await expect(login).rejects.toThrow(/정지 사유: 욕설/);
    expect(res.cookie).not.toHaveBeenCalled();
    expect(user.refreshToken).toBeNull();
  });

  it("강제 로그아웃하면 기존 액세스 토큰이 즉시 401", async () => {
    const { controllers, admin, guard } = setup();
    const { accessToken } = await controllers[provider].login(dto, { cookie: jest.fn() } as never);
    await expect(guard.canActivate(contextWith(accessToken))).resolves.toBe(true);

    await admin.forceLogout(7n, { idx: 1, email: "admin@example.com", role: "super_admin" }, undefined);

    await expect(guard.canActivate(contextWith(accessToken))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
