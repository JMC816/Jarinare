import { AdminUsersService } from "./admin-users.service";
import { SYSTEM_ACTOR_IDX } from "../audit/audit.service";

function setup() {
  const prisma = {
    user: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    schedulerRunLog: { create: jest.fn().mockResolvedValue({}) },
    schedulerJobSetting: { upsert: jest.fn().mockResolvedValue({}) },
  };
  const audit = { log: jest.fn() };
  const service = new AdminUsersService(prisma as any, audit as any);
  const runCron = () => (service as any).runSuspendExpireCron() as Promise<void>;
  return { prisma, audit, service, runCron };
}

describe("AdminUsersService — 정지 만료 자동 해제", () => {
  it("정지 중이고 종료일시가 지난 회원만 조회한다 (무기한 정지 제외)", async () => {
    const { prisma, service } = setup();
    await service.releaseExpiredSuspensions();
    const where = prisma.user.findMany.mock.calls[0][0].where;
    expect(where.status).toBe("suspended");
    expect(where.suspendedUntil.lte).toBeInstanceOf(Date);
  });

  it("만료 회원을 해제하고 종료일시를 기록 시각으로 시스템 감사 로그를 남긴다", async () => {
    const { prisma, audit, service } = setup();
    const until = new Date("2026-11-29T13:56:00.000Z");
    prisma.user.findMany.mockResolvedValueOnce([
      { idx: 5n, status: "suspended", suspendedUntil: until, suspendReason: "스팸" },
    ]);

    await expect(service.releaseExpiredSuspensions()).resolves.toBe(1);
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { idx: 5n, status: "suspended", suspendedUntil: { lte: expect.any(Date) } },
      data: { status: "active", suspendedUntil: null, suspendReason: null },
    });
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        actorIdx: SYSTEM_ACTOR_IDX,
        action: "user.unsuspend",
        targetId: "5",
        createdAt: until,
      }),
    );
  });

  it("접속 처리로 이미 해제된 회원(count 0)은 기록하지 않는다", async () => {
    const { prisma, audit, service } = setup();
    prisma.user.findMany.mockResolvedValueOnce([
      { idx: 5n, status: "suspended", suspendedUntil: new Date(Date.now() - 1000), suspendReason: null },
    ]);
    prisma.user.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(service.releaseExpiredSuspensions()).resolves.toBe(0);
    expect(audit.log).not.toHaveBeenCalled();
  });

  it("조회 후 다시 정지된 회원(종료일시 재확인 불일치 → count 0)은 풀지 않고 기록하지 않는다", async () => {
    const { prisma, audit, service } = setup();
    prisma.user.findMany.mockResolvedValueOnce([
      { idx: 7n, status: "suspended", suspendedUntil: new Date(Date.now() - 1000), suspendReason: null },
    ]);
    // 그 사이 어드민이 12/31까지 재정지 → DB 조건(suspendedUntil <= now)에 안 맞아 0건
    prisma.user.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(service.releaseExpiredSuspensions()).resolves.toBe(0);
    expect(prisma.user.updateMany.mock.calls[0][0].where.suspendedUntil.lte).toBeInstanceOf(Date);
    expect(audit.log).not.toHaveBeenCalled();
  });

  it("크론 성공 시 lastSuccessAt 을 갱신한다", async () => {
    const { prisma, runCron } = setup();
    await runCron();
    expect(prisma.schedulerJobSetting.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { name: "user-suspend-expire" } }),
    );
    expect(prisma.schedulerRunLog.create).not.toHaveBeenCalled();
  });

  it("크론 실패 시 FAILED 실행 로그를 남기고 예외를 밖으로 던지지 않는다", async () => {
    const { prisma, runCron } = setup();
    prisma.user.findMany.mockRejectedValueOnce(new Error("DB down"));
    await expect(runCron()).resolves.toBeUndefined();
    expect(prisma.schedulerRunLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        jobName: "user-suspend-expire",
        status: "FAILED",
        errorMessage: "DB down",
      }),
    });
    expect(prisma.schedulerJobSetting.upsert).not.toHaveBeenCalled();
  });
});

describe("AdminUsersService.suspendUser — 종료일시 검증", () => {
  function make() {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({ idx: 9n, status: "active", suspendedUntil: null, suspendReason: null }),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const audit = { log: jest.fn() };
    const service = new AdminUsersService(prisma as any, audit as any);
    const actor = { idx: 1, email: "a@a.com", role: "super_admin" } as any;
    return { prisma, audit, service, actor };
  }

  it("과거 종료일시면 400 INVALID_SUSPEND_UNTIL 을 던지고 정지·기록하지 않는다", async () => {
    const { prisma, audit, service, actor } = make();
    const past = new Date(Date.now() - 60_000).toISOString();
    await expect(
      service.suspendUser(9n, { until: past, reason: "테스트" }, actor, undefined),
    ).rejects.toMatchObject({ code: "INVALID_SUSPEND_UNTIL", status: 400 });
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it("미래 종료일시면 정지하고 감사 로그를 남긴다", async () => {
    const { prisma, audit, service, actor } = make();
    const future = new Date(Date.now() + 60 * 60_000).toISOString();
    await expect(
      service.suspendUser(9n, { until: future, reason: "테스트" }, actor, undefined),
    ).resolves.toEqual({ success: true });
    expect(prisma.user.update).toHaveBeenCalled();
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: "user.suspend" }));
  });
});

describe("AdminUsersService.getUser — 원문 보기", () => {
  const NAME = "홍길동";
  const EMAIL = "hong@example.com";
  const MASKED = { name: "홍**", email: "ho**@example.com" };
  const actor = { idx: 1, email: "a@a.com", role: "super_admin" } as any;

  function make() {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          idx: 9n, name: NAME, email: EMAIL, status: "active", provider: "email",
          suspendedUntil: null, suspendReason: null, membershipTierId: null,
          createdAt: new Date("2026-12-01T00:00:00.000Z"), point: 100,
        }),
      },
    };
    const audit = { log: jest.fn() };
    return { audit, service: new AdminUsersService(prisma as any, audit as any) };
  }

  it("기본 조회는 모두 마스킹하고 감사 로그를 남기지 않는다 (field 만 보내도 동일)", async () => {
    const { audit, service } = make();
    await expect(service.getUser(9n, actor, undefined, false)).resolves.toMatchObject(MASKED);
    await expect(service.getUser(9n, actor, undefined, false, "name")).resolves.toMatchObject(MASKED);
    expect(audit.log).not.toHaveBeenCalled();
  });

  it.each([
    ["name", { name: NAME, email: MASKED.email }],
    ["email", { name: MASKED.name, email: EMAIL }],
  ])("%s 을 요청하면 그 항목만 원문이고 같은 항목으로 1번 기록한다", async (field, expected) => {
    const { audit, service } = make();
    await expect(service.getUser(9n, actor, undefined, true, field)).resolves.toMatchObject(expected);
    expect(audit.log).toHaveBeenCalledTimes(1);
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: "user.view_full", targetId: "9", after: { field } }),
    );
  });

  it.each([
    ["없음", undefined],
    ["허용되지 않은 값", "phone"],
    ["여러 개(?field=name&field=email)", ["name", "email"] as unknown as string],
  ])("원문 조회인데 field 가 %s 이면 400 이고 기록하지 않는다", async (_label, field) => {
    const { audit, service } = make();
    await expect(service.getUser(9n, actor, undefined, true, field)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
    });
    expect(audit.log).not.toHaveBeenCalled();
  });
});
