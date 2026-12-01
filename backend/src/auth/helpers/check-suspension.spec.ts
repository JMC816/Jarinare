import { HttpStatus } from "@nestjs/common";
import { checkSuspension } from "./check-suspension";
import { ErrorCode } from "../../common/errors/error-code";
import type { PrismaService } from "../../prisma/prisma.service";
import { SYSTEM_ACTOR_IDX, type AuditService } from "../../audit/audit.service";

function setup(updatedCount = 1) {
  const prisma = {
    user: {
      updateMany: jest.fn().mockResolvedValue({ count: updatedCount }),
    },
  };
  const audit = { log: jest.fn() };
  return {
    prisma,
    audit,
    run: (user: Parameters<typeof checkSuspension>[0]) =>
      checkSuspension(user, prisma as unknown as PrismaService, audit as unknown as AuditService),
  };
}

describe("checkSuspension", () => {
  it("status가 suspended가 아니면 통과한다", async () => {
    const { prisma, audit, run } = setup();
    await expect(run({ idx: 1n, status: "active", suspendedUntil: null })).resolves.toBeUndefined();
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it("정지 중이고 suspendedUntil이 미래이면 403 ACCOUNT_SUSPENDED를 던진다", async () => {
    const { prisma, audit, run } = setup();
    const future = new Date(Date.now() + 1000 * 60 * 60);
    await expect(run({ idx: 1n, status: "suspended", suspendedUntil: future })).rejects.toMatchObject({
      code: ErrorCode.ACCOUNT_SUSPENDED,
      status: HttpStatus.FORBIDDEN,
    });
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it("suspendedUntil이 null이면 403 ACCOUNT_SUSPENDED를 던진다", async () => {
    const { prisma, audit, run } = setup();
    await expect(run({ idx: 1n, status: "suspended", suspendedUntil: null })).rejects.toMatchObject({
      code: ErrorCode.ACCOUNT_SUSPENDED,
      status: HttpStatus.FORBIDDEN,
    });
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it("정지 만료(suspendedUntil이 과거)이면 active로 복원하고 시스템 감사 로그를 남긴다", async () => {
    const { prisma, audit, run } = setup(1);
    const past = new Date(Date.now() - 1000);
    await expect(
      run({ idx: 2n, status: "suspended", suspendedUntil: past, suspendReason: "스팸" }),
    ).resolves.toBeUndefined();
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { idx: 2n, status: "suspended", suspendedUntil: { lte: expect.any(Date) } },
      data: { status: "active", suspendedUntil: null, suspendReason: null },
    });
    expect(audit.log).toHaveBeenCalledWith({
      actorIdx: SYSTEM_ACTOR_IDX,
      action: "user.unsuspend",
      targetType: "user",
      targetId: "2",
      before: { status: "suspended", suspendedUntil: past, suspendReason: "스팸" },
      after: { status: "active" },
      reason: "정지 기간 만료 자동 해제",
      // createdAt 을 넘기지 않음 — 기록 시각은 실제 해제 시각 (종료일시는 before 에 있음)
    });
  });

  it("동시 요청으로 이미 해제된 경우(count 0) 감사 로그를 중복 기록하지 않는다", async () => {
    const { audit, run } = setup(0);
    const past = new Date(Date.now() - 1000);
    await expect(run({ idx: 2n, status: "suspended", suspendedUntil: past })).resolves.toBeUndefined();
    expect(audit.log).not.toHaveBeenCalled();
  });
});
