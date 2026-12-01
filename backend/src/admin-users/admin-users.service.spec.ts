import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { AdminUsersService } from "./admin-users.service";
import { SYSTEM_ACTOR_IDX } from "../audit/audit.service";
import type { AuthUser } from "../auth/interfaces/auth-user.interface";
import { AuditController } from "../audit/audit.controller";
import { AdminBoardController } from "../admin-board/admin-board.controller";
import { PERMISSIONS_KEY } from "../auth/decorators/permissions.decorator";
import { AdminUsersController } from "./admin-users.controller";
import {
  AdjustPointDto,
  AdminUserHistoryQueryDto,
  AdminUserListQueryDto,
  SuspendUserDto,
} from "./dto/admin-users.dto";

describe("AdminUsersService.suspendUser — 종료일시 검증", () => {
  function make() {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          idx: 9n, status: "active", suspendedUntil: null, suspendReason: null, adminRoleId: null,
        }),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const audit = { log: jest.fn() };
    const service = new AdminUsersService(prisma as any, audit as any, {} as any);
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
    return { audit, service: new AdminUsersService(prisma as any, audit as any, {} as any) };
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

describe("AdminUsersService.listUsers — 검색 대상·정렬", () => {
  function setupList() {
    const prisma = {
      user: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      $transaction: jest.fn((queries: Promise<unknown>[]) => Promise.all(queries)),
    };
    const service = new AdminUsersService(prisma as any, { log: jest.fn() } as any, {} as any);
    // 목록과 전체 건수는 항상 같은 조건이어야 한다
    const run = async (query: AdminUserListQueryDto) => {
      await service.listUsers(query);
      // 첫 번째 findMany 는 만료된 정지 값 정리용, 마지막이 목록 조회
      const args = prisma.user.findMany.mock.calls.at(-1)[0];
      expect(prisma.user.count).toHaveBeenCalledWith({ where: args.where });
      return args;
    };
    return { run };
  }

  it.each([undefined, "all"] as const)("field=%s 이면 이메일·이름·idx 를 모두 검색한다", async (field) => {
    const { where } = await setupList().run({ q: " 12 ", field });
    expect(where).toEqual({
      OR: [{ email: { contains: "12" } }, { name: { contains: "12" } }, { idx: 12n }],
    });
  });

  it("전체 검색에서 숫자가 아니면 idx 조건은 넣지 않는다", async () => {
    const { where } = await setupList().run({ q: "kim" });
    expect(where).toEqual({ OR: [{ email: { contains: "kim" } }, { name: { contains: "kim" } }] });
  });

  it.each(["email", "name"] as const)("field=%s 이면 해당 항목만 검색한다 (숫자여도 idx 제외)", async (field) => {
    const { where } = await setupList().run({ q: "12", field });
    expect(where).toEqual({ OR: [{ [field]: { contains: "12" } }] });
  });

  it("field=idx 이면 번호가 정확히 일치하는 회원만 검색한다", async () => {
    const { where } = await setupList().run({ q: "12", field: "idx" });
    expect(where).toEqual({ OR: [{ idx: 12n }] });
  });

  it.each(["kim", "99999999999999999999"])(
    "field=idx 인데 회원 번호가 될 수 없는 값(%s)이면 결과가 없다",
    async (q) => {
      // Prisma 에서 빈 OR 은 항상 0건
      const { where } = await setupList().run({ q, field: "idx" });
      expect(where).toEqual({ OR: [] });
    },
  );

  it("검색어가 공백뿐이면 field 와 무관하게 검색 조건을 넣지 않는다", async () => {
    const { where } = await setupList().run({ q: "  ", field: "idx" });
    expect(where).toEqual({});
  });

  it("상태·가입 경로 조건과 검색 대상을 함께 적용한다", async () => {
    const { where } = await setupList().run({ q: "kim", field: "name", status: "active", provider: "kakao" });
    expect(where).toEqual({
      AND: [
        {
          status: { not: "withdrawn" },
          OR: [{ suspendedUntil: null }, { suspendedUntil: { lte: expect.any(Date) } }],
        },
      ],
      provider: "kakao",
      OR: [{ name: { contains: "kim" } }],
    });
  });

  it("정지 필터는 현재 정지 중인 회원만, 탈퇴 필터는 status 로 조회한다", async () => {
    expect((await setupList().run({ status: "suspended" })).where).toEqual({
      AND: [{ suspendedUntil: { gt: expect.any(Date) } }],
    });
    expect((await setupList().run({ status: "withdrawn" })).where).toEqual({ status: "withdrawn" });
  });

  it.each([
    [undefined, "desc"],
    ["createdAt_desc", "desc"],
    ["createdAt_asc", "asc"],
  ] as const)("sort=%s 이면 가입일 %s, 가입일이 같으면 idx 로 정렬한다", async (sort, dir) => {
    const { orderBy } = await setupList().run({ sort });
    expect(orderBy).toEqual([{ createdAt: dir }, { idx: dir }]);
  });
});

describe("AdminUserListQueryDto — 검색 대상·정렬 검증", () => {
  const errorsOf = async (query: object) =>
    (await validate(plainToInstance(AdminUserListQueryDto, query), {
      whitelist: true,
      forbidNonWhitelisted: true,
    })).map((e) => e.property);

  it("허용된 값과 생략은 통과한다", async () => {
    await expect(errorsOf({})).resolves.toEqual([]);
    for (const field of ["all", "email", "name", "idx"]) {
      await expect(errorsOf({ field })).resolves.toEqual([]);
    }
    for (const sort of ["createdAt_desc", "createdAt_asc"]) {
      await expect(errorsOf({ sort })).resolves.toEqual([]);
    }
  });

  it("허용되지 않은 값은 거부한다", async () => {
    await expect(errorsOf({ field: "password", sort: "password_asc" })).resolves.toEqual(["field", "sort"]);
  });
});

describe("AdminUsersService — 정지·해제·강제 로그아웃 조건", () => {
  const PERMISSIONS: Record<string, string[]> = {
    OPERATOR: ["user:suspend"],
    SUPER_ADMIN: ["user:suspend", "admin:manage"],
    super_admin: ["user:suspend", "admin:manage"],
  };
  const operator: AuthUser = { idx: 1, email: "op@a.com", role: "operator", adminRoleCode: "OPERATOR" };
  const superAdmin: AuthUser = { idx: 2, email: "sa@a.com", role: "super_admin", adminRoleCode: "SUPER_ADMIN" };

  function make(target: Record<string, unknown> = {}) {
    const user = {
      idx: 9n, status: "active", suspendedUntil: null, suspendReason: null, adminRoleId: null, ...target,
    };
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue(user),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const audit = { log: jest.fn() };
    const rolePermissions = {
      hasPermission: jest.fn(async (role: string, p: string) => (PERMISSIONS[role] ?? []).includes(p)),
    };
    const service = new AdminUsersService(prisma as any, audit as any, rolePermissions as any);
    const suspend = (actor: AuthUser, idx = 9n) =>
      service.suspendUser(
        idx,
        { until: new Date(Date.now() + 60 * 60_000).toISOString(), reason: "테스트" },
        actor,
        undefined,
      );
    const forceLogout = (actor: AuthUser, idx = 9n) => service.forceLogout(idx, actor, undefined);
    const expectUnchanged = () => {
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
      expect(audit.log).not.toHaveBeenCalled();
    };
    return { prisma, audit, service, actions: { suspend, forceLogout }, expectUnchanged };
  }

  describe("정지 해제", () => {
    it.each(["active", "withdrawn", "suspended"])("종료일시가 없는 %s 회원이면 409 를 던지고 변경·기록하지 않는다", async (status) => {
      const { service, expectUnchanged } = make({ status });
      await expect(service.unsuspendUser(9n, operator, undefined)).rejects.toMatchObject({
        code: "CONFLICT",
        status: 409,
      });
      expectUnchanged();
    });

    it("정지 기간이 끝난 회원이면 409 를 던지고 변경·기록하지 않는다", async () => {
      const { service, expectUnchanged } = make({ status: "suspended", suspendedUntil: new Date(Date.now() - 1) });
      await expect(service.unsuspendUser(9n, operator, undefined)).rejects.toMatchObject({ status: 409 });
      expectUnchanged();
    });

    it("정지된 회원이면 DB 상태를 다시 확인하며 해제하고 감사 로그를 남긴다", async () => {
      const { prisma, audit, service } = make({ status: "suspended", suspendedUntil: new Date(Date.now() + 60_000) });
      await expect(service.unsuspendUser(9n, operator, undefined)).resolves.toEqual({ success: true });
      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: { idx: 9n, suspendedUntil: { gt: expect.any(Date) } },
        data: { status: "active", suspendedUntil: null, suspendReason: null },
      });
      expect(audit.log).toHaveBeenCalledTimes(1);
      expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: "user.unsuspend", actorIdx: 1 }));
    });

    it("조회 후 이미 해제됐으면(count 0) 409 를 던지고 기록하지 않는다", async () => {
      const { prisma, audit, service } = make({ status: "suspended", suspendedUntil: new Date(Date.now() + 60_000) });
      prisma.user.updateMany.mockResolvedValueOnce({ count: 0 });
      await expect(service.unsuspendUser(9n, operator, undefined)).rejects.toMatchObject({ status: 409 });
      expect(audit.log).not.toHaveBeenCalled();
    });
  });

  it("자기 자신은 admin:manage 가 있어도 정지할 수 없다 (403)", async () => {
    const { actions, expectUnchanged } = make({ idx: 2n, adminRoleId: 1n });
    await expect(actions.suspend(superAdmin, 2n)).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
      message: "자기 자신은 정지할 수 없습니다.",
    });
    expectUnchanged();
  });

  describe.each(["suspend", "forceLogout"] as const)("어드민 계정 대상 — %s", (action) => {
    it("admin:manage 가 없으면 403 을 던지고 변경·기록하지 않는다", async () => {
      const { actions, expectUnchanged } = make({ adminRoleId: 1n });
      await expect(actions[action](operator)).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });
      expectUnchanged();
    });

    it("admin:manage 가 있으면 처리하고 감사 로그를 남긴다", async () => {
      const { actions, prisma, audit } = make({ adminRoleId: 1n });
      await expect(actions[action](superAdmin)).resolves.toEqual({ success: true });
      expect(prisma.user.update).toHaveBeenCalledTimes(1);
      expect(audit.log).toHaveBeenCalledTimes(1);
    });

    it("adminRoleCode 가 없는 토큰은 role 로 권한을 확인한다 (PermissionsGuard 와 동일)", async () => {
      const { actions } = make({ adminRoleId: 1n });
      await expect(
        actions[action]({ ...superAdmin, adminRoleCode: undefined }),
      ).resolves.toEqual({ success: true });
    });

    it("일반 회원은 admin:manage 없이도 처리할 수 있다", async () => {
      const { actions, prisma } = make();
      await expect(actions[action](operator)).resolves.toEqual({ success: true });
      expect(prisma.user.update).toHaveBeenCalledTimes(1);
    });
  });
});

describe("AdminUsersService — 회원별 게시글·어드민 작업 조회", () => {
  function make(user: object | null = { idx: 9n }) {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue(user) },
      board: { count: jest.fn().mockResolvedValue(21), findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn((queries: Promise<unknown>[]) => Promise.all(queries)),
    };
    const audit = { log: jest.fn(), list: jest.fn() };
    const service = new AdminUsersService(prisma as any, audit as any, {} as any);
    return { prisma, audit, service };
  }

  it("게시글은 해당 회원이 쓴 글만 조회하고 화면에 필요한 값만 반환한다", async () => {
    const { prisma, service } = make();
    const createdAt = new Date();
    prisma.board.findMany.mockResolvedValueOnce([
      { id: 5n, type: "free", title: "제목", isHidden: true, isPinned: false, createdAt },
    ]);

    await expect(service.listBoards(9n, { page: 2 })).resolves.toEqual({
      data: [{ id: "5", type: "free", title: "제목", isHidden: true, isPinned: false, createdAt }],
      total: 21,
      page: 2,
      totalPages: 2,
    });
    expect(prisma.board.count).toHaveBeenCalledWith({ where: { authorIdx: 9n } });
    expect(prisma.board.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { authorIdx: 9n },
        skip: 20,
        take: 20,
        select: { id: true, type: true, title: true, isHidden: true, isPinned: true, createdAt: true },
      }),
    );
  });

  it("어드민 작업은 해당 회원 대상 기록만 조회하고 관리자 IP 는 반환하지 않는다", async () => {
    const { audit, service } = make();
    const item = {
      id: "1", actorIdx: 1, actorName: "관리자", action: "user.suspend", targetType: "user",
      targetId: "9", reason: "스팸", createdAt: new Date(), after: { status: "suspended" },
    };
    audit.list.mockResolvedValueOnce({ items: [{ ...item, ip: "10.0.0.1" }], total: 1, page: 1, totalPages: 1 });

    const result = await service.listAuditLogs(9n, {});

    expect(result).toEqual({ items: [item], total: 1, page: 1, totalPages: 1 });
    expect(result.items[0]).not.toHaveProperty("ip");
    // 자동 해제(시스템) 기록만 제외하고, 관리자가 직접 해제한 기록은 조회한다
    expect(audit.list).toHaveBeenCalledWith(
      { targetType: "user", targetId: "9", page: 1, limit: 10 },
      { NOT: { action: "user.unsuspend", actorIdx: BigInt(SYSTEM_ACTOR_IDX) } },
    );
  });

  it.each(["listBoards", "listAuditLogs"] as const)("%s — 없는 회원이면 404, 이력을 조회하지 않는다", async (method) => {
    const { prisma, audit, service } = make(null);
    await expect(service[method](9n, {})).rejects.toMatchObject({ code: "USER_NOT_FOUND", status: 404 });
    expect(prisma.board.findMany).not.toHaveBeenCalled();
    expect(audit.list).not.toHaveBeenCalled();
  });
});

describe("회원별 이력 API — 권한·파라미터", () => {
  const permissionsOf = (handler: object) => Reflect.getMetadata(PERMISSIONS_KEY, handler);

  it("회원별 게시글·어드민 작업은 user:read 로 조회한다", () => {
    expect(permissionsOf(AdminUsersController.prototype.listBoards)).toEqual(["user:read"]);
    expect(permissionsOf(AdminUsersController.prototype.listAuditLogs)).toEqual(["user:read"]);
  });

  it("전체 조회 API 의 권한은 그대로 유지한다", () => {
    expect(permissionsOf(AdminBoardController.prototype.listBoards)).toEqual(["board:manage"]);
    expect(permissionsOf(AuditController.prototype.list)).toEqual(["admin:manage"]);
    expect(permissionsOf(AuditController.prototype.get)).toEqual(["admin:manage"]);
  });

  it.each(["authorIdx", "targetId", "targetType", "actor", "limit"])(
    "다른 회원의 이력을 조회하거나 건수를 바꾸는 파라미터(%s)는 거부한다",
    async (key) => {
      const errors = await validate(plainToInstance(AdminUserHistoryQueryDto, { page: "1", [key]: "3" }), {
        whitelist: true,
        forbidNonWhitelisted: true,
      });
      expect(errors.map((e) => e.property)).toEqual([key]);
    },
  );
});

describe("AdminUsersService — 포인트 조정", () => {
  const actor: AuthUser = { idx: 1, email: "sa@a.com", role: "super_admin", adminRoleCode: "SUPER_ADMIN" };
  const INT_MAX = 2_147_483_647;

  function make(balance: number) {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ point: balance }]),
      user: { update: jest.fn().mockResolvedValue({}) },
      pointHistory: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = { $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)) };
    const audit = { log: jest.fn() };
    const service = new AdminUsersService(prisma as any, audit as any, {} as any);
    return { tx, audit, service };
  }

  it("입력한 사유를 포인트 이력의 memo 에 저장한다", async () => {
    const { tx, service } = make(0);
    await service.adjustPoints(9n, { amount: 1000, reason: "이벤트 보상" }, actor, undefined);
    expect(tx.pointHistory.create).toHaveBeenCalledWith({
      data: { userIdx: 9n, amount: 1000, reason: "ADMIN_ADJUST", memo: "이벤트 보상" },
    });
  });

  it("지급 후 잔액이 INT 최댓값을 넘으면 400 을 던지고 변경·기록하지 않는다", async () => {
    const { tx, audit, service } = make(INT_MAX - 999);
    await expect(
      service.adjustPoints(9n, { amount: 1000, reason: "사유" }, actor, undefined),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tx.pointHistory.create).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it("지급 후 잔액이 INT 최댓값과 같으면 처리한다", async () => {
    const { service } = make(INT_MAX - 1000);
    await expect(
      service.adjustPoints(9n, { amount: 1000, reason: "사유" }, actor, undefined),
    ).resolves.toMatchObject({ success: true, point: INT_MAX });
  });

  it("포인트 이력 조회에 memo 를 포함한다", async () => {
    const row = { id: 1n, amount: 1000, reason: "ADMIN_ADJUST", memo: "이벤트 보상", createdAt: new Date() };
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({ idx: 9n }) },
      pointHistory: { count: jest.fn().mockResolvedValue(1), findMany: jest.fn().mockResolvedValue([row]) },
      $transaction: jest.fn((queries: Promise<unknown>[]) => Promise.all(queries)),
    };
    const service = new AdminUsersService(prisma as any, {} as any, {} as any);
    const result = await service.listPointHistories(9n, {});
    expect(prisma.pointHistory.findMany.mock.calls[0][0].select).toMatchObject({ reason: true, memo: true });
    expect(result.data).toEqual([{ ...row, id: "1" }]);
  });
});

describe("포인트·정지 DTO — 금액 범위, 사유 공백", () => {
  const check = async (cls: new () => object, body: object) => {
    const dto = plainToInstance(cls, body) as { reason: string };
    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
    return { dto, fields: errors.map((e) => e.property) };
  };
  const until = "2099-01-01T00:00:00.000Z";

  it.each([1, -1, 1_000_000, -1_000_000])("금액 %d 은 통과한다", async (amount) => {
    expect((await check(AdjustPointDto, { amount, reason: "사유" })).fields).toEqual([]);
  });

  it.each([1_000_001, -1_000_001, 2_147_483_648, 1e21, 1.5, "1000"])("금액 %p 은 거부한다", async (amount) => {
    expect((await check(AdjustPointDto, { amount, reason: "사유" })).fields).toEqual(["amount"]);
  });

  describe.each([
    ["포인트", AdjustPointDto, { amount: 1000 }],
    ["정지", SuspendUserDto, { until }],
  ] as [string, new () => object, object][])("%s 사유", (_name, cls, base) => {
    it.each(["", "   ", "\n\t ", undefined, null, 123, "가".repeat(256)])("%p 은 거부한다", async (reason) => {
      expect((await check(cls, { ...base, reason })).fields).toEqual(["reason"]);
    });

    it("앞뒤 공백을 제거하고, 제거한 길이로 255자까지 허용한다", async () => {
      const { dto, fields } = await check(cls, { ...base, reason: `  ${"가".repeat(255)}\n` });
      expect(fields).toEqual([]);
      expect(dto.reason).toBe("가".repeat(255));
    });
  });
});

describe("AdminUsersService — 정지 기간이 끝난 회원 표시", () => {
  const base = {
    idx: 9n, name: "홍길동", email: "hong@a.com", status: "suspended", suspendReason: "스팸",
    provider: "email", membershipTierId: null, adminRoleId: null, createdAt: new Date(), point: 0,
  };
  const actor: AuthUser = { idx: 1, email: "sa@a.com", role: "super_admin" };

  function make(suspendedUntil: Date | null) {
    const user = { ...base, suspendedUntil };
    const prisma = {
      user: {
        count: jest.fn().mockResolvedValue(1),
        findMany: jest.fn().mockResolvedValue([user]),
        findUnique: jest.fn().mockResolvedValue(user),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      $transaction: jest.fn((queries: Promise<unknown>[]) => Promise.all(queries)),
    };
    const audit = { log: jest.fn() };
    return { audit, service: new AdminUsersService(prisma as any, audit as any, {} as any) };
  }

  it.each([new Date(Date.now() - 1), null])("종료일시가 지났거나 없으면(%p) 목록·상세에서 정상 회원으로 보여준다", async (until) => {
    const { service } = make(until);
    const expected = { status: "active", suspendedUntil: null, suspendReason: null };
    expect((await service.listUsers({})).data[0]).toMatchObject(expected);
    expect(await service.getUser(9n, actor, undefined, false)).toMatchObject(expected);
  });

  it("정지 중이면 정지 정보를 그대로 보여준다", async () => {
    const until = new Date(Date.now() + 60_000);
    const { service } = make(until);
    const expected = { status: "suspended", suspendedUntil: until, suspendReason: "스팸" };
    expect((await service.listUsers({})).data[0]).toMatchObject(expected);
    expect(await service.getUser(9n, actor, undefined, false)).toMatchObject(expected);
  });

  it("기간이 끝난 회원을 다시 정지하면 변경 전 상태를 정상으로 기록한다", async () => {
    const { audit, service } = make(new Date(Date.now() - 1));
    const until = new Date(Date.now() + 60_000).toISOString();
    await service.suspendUser(9n, { until, reason: "재정지" }, actor, undefined);
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ before: { status: "active", suspendedUntil: null, suspendReason: null } }),
    );
  });
});

describe("AdminUsersService.listUsers — 만료된 정지 값 정리", () => {
  const expiredWhere = { status: { not: "withdrawn" }, suspendedUntil: { lte: expect.any(Date) } };

  function make(expired: { idx: bigint }[]) {
    const prisma = {
      user: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]).mockResolvedValueOnce(expired),
        updateMany: jest.fn().mockResolvedValue({ count: expired.length }),
      },
      $transaction: jest.fn((queries: Promise<unknown>[]) => Promise.all(queries)),
    };
    const audit = { log: jest.fn() };
    return { prisma, audit, service: new AdminUsersService(prisma as any, audit as any, {} as any) };
  }

  afterEach(() => jest.restoreAllMocks());

  it("기간이 끝난 회원의 값을 먼저 지운 뒤 목록을 조회하고, 감사 로그는 남기지 않는다", async () => {
    const { prisma, audit, service } = make([{ idx: 5n }, { idx: 7n }]);
    await service.listUsers({});
    expect(prisma.user.findMany.mock.calls[0][0]).toEqual({ where: expiredWhere, select: { idx: true } });
    // 찾은 뒤 다시 정지된 회원은 지우지 않도록 종료일시를 다시 확인
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { idx: { in: [5n, 7n] }, ...expiredWhere },
      data: { status: "active", suspendedUntil: null, suspendReason: null },
    });
    expect(prisma.user.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
      prisma.user.findMany.mock.invocationCallOrder[1],
    );
    expect(audit.log).not.toHaveBeenCalled();
  });

  it("기간이 끝난 회원이 없으면 DB 를 수정하지 않는다", async () => {
    const { prisma, service } = make([]);
    await service.listUsers({});
    expect(prisma.user.findMany).toHaveBeenCalledTimes(2);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it("정리에 실패해도 로그만 남기고 목록을 반환한다", async () => {
    const { prisma, service } = make([{ idx: 5n }]);
    const error = jest.spyOn(Logger.prototype, "error").mockImplementation();
    prisma.user.updateMany.mockRejectedValueOnce(new Error("DB down"));
    await expect(service.listUsers({})).resolves.toMatchObject({ data: [], total: 0 });
    expect(error).toHaveBeenCalledTimes(1);
  });
});
