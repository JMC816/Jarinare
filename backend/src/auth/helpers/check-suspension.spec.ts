import { HttpStatus, Logger } from "@nestjs/common";
import {
  activeUserWhere,
  checkSuspension,
  isSuspended,
  suspendedUserWhere,
  suspensionMessage,
  ADMIN_DEACTIVATED_REASON,
} from "./check-suspension";
import { ErrorCode } from "../../common/errors/error-code";
import type { PrismaService } from "../../prisma/prisma.service";

const NOW = new Date("2026-12-05T09:00:00.000Z");
const at = (ms: number) => new Date(NOW.getTime() + ms);

describe("정지 여부 판단", () => {
  it.each([
    ["종료일시 없음", null, false],
    ["종료 1ms 전", at(1), true],
    ["종료 시각", at(0), false],
    ["종료 1ms 후", at(-1), false],
  ])("%s (%p) → %p", (_name, suspendedUntil, expected) => {
    expect(isSuspended({ suspendedUntil }, NOW)).toBe(expected);
  });

  it.each(["active", "suspended"])("status(%s)와 무관하게 종료일시로만 판단한다", (status) => {
    const user = (suspendedUntil: Date | null) => ({ status, suspendedUntil });
    expect(isSuspended(user(at(1)), NOW)).toBe(true);
    expect(isSuspended(user(null), NOW)).toBe(false);
  });

  it("조회 조건도 같은 기준을 쓴다 (종료 시각부터 정상 회원)", () => {
    expect(suspendedUserWhere(NOW)).toEqual({ suspendedUntil: { gt: NOW } });
    expect(activeUserWhere(NOW)).toEqual({
      status: { not: "withdrawn" },
      OR: [{ suspendedUntil: null }, { suspendedUntil: { lte: NOW } }],
    });
  });
});

describe("checkSuspension", () => {
  function setup() {
    const prisma = { user: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) } };
    const run = (suspendedUntil: Date | null) =>
      checkSuspension({ idx: 5n, suspendedUntil }, prisma as unknown as PrismaService);
    return { prisma, run };
  }

  beforeEach(() => jest.useFakeTimers().setSystemTime(NOW));
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("정지 중이면 403 ACCOUNT_SUSPENDED 를 던지고 DB 값을 지우지 않는다", async () => {
    const { prisma, run } = setup();
    await expect(run(at(1))).rejects.toMatchObject({
      code: ErrorCode.ACCOUNT_SUSPENDED,
      status: HttpStatus.FORBIDDEN,
    });
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it("종료일시가 없으면 DB 를 수정하지 않고 통과한다", async () => {
    const { prisma, run } = setup();
    await expect(run(null)).resolves.toBeUndefined();
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it.each([0, -1])("종료 시각이 됐거나 지났으면(%dms) 남은 정지 값을 지우고 통과한다", async (ms) => {
    const { prisma, run } = setup();
    await expect(run(at(ms))).resolves.toBeUndefined();
    // 조회 후 다시 정지된 회원은 지우지 않도록 종료일시를 다시 확인, 탈퇴 회원은 제외
    expect(prisma.user.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { idx: 5n, status: { not: "withdrawn" }, suspendedUntil: { lte: NOW } },
      data: { status: "active", suspendedUntil: null, suspendReason: null },
    });
  });

  it("값을 지우지 못해도 로그만 남기고 통과한다", async () => {
    const { prisma, run } = setup();
    const error = jest.spyOn(Logger.prototype, "error").mockImplementation();
    prisma.user.updateMany.mockRejectedValueOnce(new Error("DB down"));
    await expect(run(at(-1))).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledTimes(1);
  });
});

describe("정지 안내 문구", () => {
  it("사유와 종료일시(KST)를 줄마다 보여준다", () => {
    // 2026-12-31T14:59:00Z = 2026-12-31 23:59 KST
    const msg = suspensionMessage({ suspendedUntil: new Date("2026-12-31T14:59:00Z"), suspendReason: "욕설 댓글" });
    expect(msg).toBe("정지된 계정입니다.\n정지 사유: 욕설 댓글\n정지 종료: 2026.12.31 23:59\n고객센터에 문의해 주세요.");
  });

  it("비활성화된 관리자는 내부 사유·2099년 종료일 대신 비활성화 안내", () => {
    const msg = suspensionMessage({ suspendedUntil: new Date("2099-12-31"), suspendReason: ADMIN_DEACTIVATED_REASON });
    expect(msg).toBe("비활성화된 관리자 계정입니다.\n최고 관리자에게 문의해 주세요.");
    expect(msg).not.toMatch(/admin_deactivated|2099/);
  });

  it("2099년 이후 종료는 무기한으로 안내", () => {
    const msg = suspensionMessage({ suspendedUntil: new Date("2099-12-31"), suspendReason: "중대 위반" });
    expect(msg).toBe("정지된 계정입니다.\n정지 사유: 중대 위반\n정지 종료: 무기한\n고객센터에 문의해 주세요.");
  });

  it("사유가 없으면 사유 줄을 생략한다", () => {
    const msg = suspensionMessage({ suspendedUntil: new Date("2027-01-01T00:00:00Z"), suspendReason: null });
    expect(msg).toBe("정지된 계정입니다.\n정지 종료: 2027.01.01 09:00\n고객센터에 문의해 주세요.");
  });
});
