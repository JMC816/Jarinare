import { ExecutionContext, UnauthorizedException } from "@nestjs/common";
import { HttpStatus } from "@nestjs/common";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import * as checkSuspensionModule from "../helpers/check-suspension";
import { toSessionId } from "../auth.service";

jest.mock("../helpers/check-suspension");

const mockCheckSuspension = checkSuspensionModule.checkSuspension as jest.MockedFunction<
  typeof checkSuspensionModule.checkSuspension
>;

function mockContext(token: string | undefined): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({
        headers: token ? { authorization: `Bearer ${token}` } : {},
        query: {},
        user: undefined,
      }),
    }),
  } as unknown as ExecutionContext;
}

describe("JwtAuthGuard — 정지 차단", () => {
  let guard: JwtAuthGuard;
  let mockJwtService: jest.Mocked<{ verifyAsync: jest.Mock }>;
  let mockReflector: jest.Mocked<{ getAllAndOverride: jest.Mock }>;
  let mockPrisma: jest.Mocked<{ user: { findUnique: jest.Mock } }>;

  const future = new Date(Date.now() + 1000 * 60 * 60);

  beforeEach(() => {
    mockJwtService = { verifyAsync: jest.fn().mockResolvedValue({ sub: 1, email: "test@test.com", role: "user" }) } as any;
    mockReflector = { getAllAndOverride: jest.fn().mockReturnValue(false) } as any;
    mockPrisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({ status: "suspended", suspendedUntil: future }),
      },
    } as any;
    guard = new JwtAuthGuard(mockJwtService as any, mockReflector as any, mockPrisma as any, { log: jest.fn() } as any);
    mockCheckSuspension.mockReset();
  });

  it("정지 중이면 403 ACCOUNT_SUSPENDED를 던진다", async () => {
    mockCheckSuspension.mockRejectedValue(
      new AppException(ErrorCode.ACCOUNT_SUSPENDED, "정지된 계정입니다.", HttpStatus.FORBIDDEN),
    );
    await expect(guard.canActivate(mockContext("valid-token"))).rejects.toMatchObject({
      code: ErrorCode.ACCOUNT_SUSPENDED,
      status: HttpStatus.FORBIDDEN,
    });
    expect(mockCheckSuspension).toHaveBeenCalledTimes(1);
  });

  it("종료일이 지났으면 통과한다", async () => {
    mockCheckSuspension.mockResolvedValue(undefined);
    await expect(guard.canActivate(mockContext("valid-token"))).resolves.toBe(true);
    expect(mockCheckSuspension).toHaveBeenCalledTimes(1);
  });
});

describe("JwtAuthGuard — 세션(sid) 무효화", () => {
  const REFRESH = "refresh-token-abc";
  let mockJwtService: { verifyAsync: jest.Mock };
  let mockPrisma: { user: { findUnique: jest.Mock } };
  let guard: JwtAuthGuard;

  beforeEach(() => {
    mockJwtService = { verifyAsync: jest.fn() };
    mockPrisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          status: "active", suspendedUntil: null, suspendReason: null, refreshToken: REFRESH,
        }),
      },
    };
    guard = new JwtAuthGuard(
      mockJwtService as any,
      { getAllAndOverride: jest.fn().mockReturnValue(false) } as any,
      mockPrisma as any,
      { log: jest.fn() } as any,
    );
    mockCheckSuspension.mockReset();
    mockCheckSuspension.mockResolvedValue(undefined);
  });

  const payload = (sid?: string) => ({ sub: 1, email: "a@a.com", role: "user", ...(sid ? { sid } : {}) });

  it("sid 가 DB 리프레시 토큰 해시와 일치하면 통과한다", async () => {
    mockJwtService.verifyAsync.mockResolvedValue(payload(toSessionId(REFRESH)));
    await expect(guard.canActivate(mockContext("t"))).resolves.toBe(true);
  });

  it("강제 로그아웃으로 리프레시 토큰이 지워졌으면 401", async () => {
    mockJwtService.verifyAsync.mockResolvedValue(payload(toSessionId(REFRESH)));
    mockPrisma.user.findUnique.mockResolvedValue({
      status: "active", suspendedUntil: null, suspendReason: null, refreshToken: null,
    });
    await expect(guard.canActivate(mockContext("t"))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("다른 곳에서 재로그인해 리프레시 토큰이 바뀌었으면 401", async () => {
    mockJwtService.verifyAsync.mockResolvedValue(payload(toSessionId("old-refresh-token")));
    await expect(guard.canActivate(mockContext("t"))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("sid 가 없는 토큰(소셜 로그인·배포 전 발급)은 리프레시 토큰과 무관하게 통과한다", async () => {
    mockJwtService.verifyAsync.mockResolvedValue(payload());
    mockPrisma.user.findUnique.mockResolvedValue({
      status: "active", suspendedUntil: null, suspendReason: null, refreshToken: null,
    });
    await expect(guard.canActivate(mockContext("t"))).resolves.toBe(true);
  });
});
