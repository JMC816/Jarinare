import { AdminReportsService, periodStart } from "./admin-reports.service";
import { PERMISSIONS_KEY } from "../auth/decorators/permissions.decorator";
import { AdminReportsController } from "./admin-reports.controller";

const actor = { idx: 1, email: "a@a.com", role: "super_admin" } as any;

function make(overrides: Record<string, any> = {}) {
  const prisma: any = {
    report: {
      groupBy: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      updateMany: jest.fn().mockResolvedValue({ count: 2 }),
    },
    board: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    comment: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    user: { findMany: jest.fn().mockResolvedValue([]) },
    adminAuditLog: { count: jest.fn().mockResolvedValue(0) },
    ...overrides,
  };
  // 인터랙티브 트랜잭션 — 콜백에 prisma 자신을 tx 로 넘긴다
  prisma.$transaction = jest.fn((fn: (tx: any) => unknown) => fn(prisma));
  const audit = { log: jest.fn() };
  const service = new AdminReportsService(prisma, audit as any);
  return { prisma, audit, service };
}

describe("periodStart (KST)", () => {
  // 2026-12-16(수) 10:00 KST = 2026-12-16T01:00:00Z
  const now = new Date("2026-12-16T01:00:00Z");

  it("today 는 KST 자정", () => {
    expect(periodStart("today", now).toISOString()).toBe("2026-12-15T15:00:00.000Z");
  });

  it("week 는 KST 월요일 자정", () => {
    expect(periodStart("week", now).toISOString()).toBe("2026-12-13T15:00:00.000Z");
  });

  it("month 는 KST 1일 자정", () => {
    expect(periodStart("month", now).toISOString()).toBe("2026-11-30T15:00:00.000Z");
  });

  it("일요일 밤에도 이번 주는 그 주 월요일부터", () => {
    // 2026-12-20(일) 23:00 KST
    expect(periodStart("week", new Date("2026-12-20T14:00:00Z")).toISOString()).toBe("2026-12-13T15:00:00.000Z");
  });
});

describe("AdminReportsService.createReport (재신고)", () => {
  const dto = { targetType: "comment", targetId: "7", reasonCode: "etc", detail: "도배" } as any;

  function setup(existing: { status: string } | null) {
    const ctx = make();
    ctx.prisma.report.findFirst = jest.fn().mockResolvedValue(existing);
    ctx.prisma.report.create = jest.fn().mockResolvedValue({ id: 1n, reporterIdx: 3n, targetId: 7n, status: "RECEIVED" });
    return ctx;
  }

  it("반려되지 않은 기존 신고만 중복으로 본다", async () => {
    const { prisma, service } = setup(null);
    await service.createReport(dto, 3n);
    expect(prisma.report.findFirst.mock.calls[0][0].where).toMatchObject({
      reporterIdx: 3n,
      targetType: "comment",
      targetId: 7n,
      status: { not: "REJECTED" },
    });
    expect(prisma.report.create).toHaveBeenCalled();
  });

  it("대기 중인 신고가 있으면 409", async () => {
    const { prisma, service } = setup({ status: "RECEIVED" });
    await expect(service.createReport(dto, 3n)).rejects.toMatchObject({ status: 409 });
    expect(prisma.report.create).not.toHaveBeenCalled();
  });

  it("숨김 처리된 신고가 있으면 409", async () => {
    const { prisma, service } = setup({ status: "RESOLVED" });
    await expect(service.createReport(dto, 3n)).rejects.toMatchObject({ status: 409 });
    expect(prisma.report.create).not.toHaveBeenCalled();
  });
});

describe("AdminReportsService.listReportedTargets (post)", () => {
  const groups = [
    { targetId: 10n, _count: { _all: 2 }, _max: { createdAt: new Date("2026-12-15T05:00:00Z") } },
    { targetId: 20n, _count: { _all: 5 }, _max: { createdAt: new Date("2026-12-15T01:00:00Z") } },
    { targetId: 30n, _count: { _all: 1 }, _max: { createdAt: new Date("2026-12-15T09:00:00Z") } },
  ];

  function setup(pendingIds: bigint[]) {
    const ctx = make();
    ctx.prisma.report.groupBy.mockImplementation((args: any) => {
      if (args.by.length === 2) return Promise.resolve([]); // 사유별 집계
      if (args._count) return Promise.resolve(groups);
      return Promise.resolve(pendingIds.map((targetId) => ({ targetId })));
    });
    ctx.prisma.board.findMany.mockImplementation((args: any) =>
      Promise.resolve(
        (args.where.id?.in ?? []).map((id: bigint) => ({ id, title: `글${id}`, type: "free", isHidden: id === 30n })),
      ),
    );
    return ctx;
  }

  it("기본값: 미처리 게시글만, 신고 많은 순", async () => {
    const { service } = setup([10n, 20n]);
    const res = await service.listReportedTargets("post", {});
    expect(res.data.map((p) => p.targetId)).toEqual(["20", "10"]);
    expect(res.data.every((p) => p.status === "pending")).toBe(true);
    expect(res.total).toBe(2);
  });

  it("처리 완료 필터는 미처리 신고가 없는 게시글, 숨김 여부를 상태로 표시", async () => {
    const { service } = setup([10n, 20n]);
    const res = await service.listReportedTargets("post", { status: "resolved" });
    expect(res.data).toHaveLength(1);
    expect(res.data[0]).toMatchObject({ targetId: "30", status: "hidden" });
  });

  it("최신 신고 순 정렬", async () => {
    const { service } = setup([]);
    const res = await service.listReportedTargets("post", { status: "all", sort: "latest" });
    expect(res.data.map((p) => p.targetId)).toEqual(["30", "10", "20"]);
  });

  it("검색 결과 게시글이 없으면 신고를 조회하지 않고 빈 목록", async () => {
    const { service, prisma } = make();
    prisma.board.findMany.mockResolvedValue([]);
    const res = await service.listReportedTargets("post", { q: "없는제목" });
    expect(res).toEqual({ data: [], total: 0, page: 1, totalPages: 0 });
    expect(prisma.report.groupBy).not.toHaveBeenCalled();
  });

  it("검색어가 숫자면 작성자 idx 로도 검색", async () => {
    const { service, prisma } = make();
    prisma.board.findMany.mockResolvedValue([]);
    await service.listReportedTargets("post", { q: "42" });
    expect(prisma.board.findMany.mock.calls[0][0].where.OR).toEqual([
      { title: { contains: "42" } },
      { authorIdx: 42n },
    ]);
  });
});

describe("AdminReportsService.resolveTargetReports", () => {
  it("미처리 신고가 없으면 409 를 던지고 아무것도 바꾸지 않는다", async () => {
    const { service, prisma, audit } = make();
    await expect(service.resolveTargetReports("post", 10n, "hide", undefined, actor, undefined)).rejects.toMatchObject({
      status: 409,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it("hide: 미처리 신고를 RESOLVED/hide 로 바꾸고 게시글을 숨긴다", async () => {
    const { service, prisma, audit } = make();
    prisma.report.findMany.mockResolvedValue([{ id: 1n }, { id: 2n }]);
    const res = await service.resolveTargetReports("post", 10n, "hide", "홍보글", actor, "1.1.1.1");

    expect(prisma.report.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: { in: [1n, 2n] }, status: { in: ["RECEIVED", "REVIEWING"] } },
      data: { status: "RESOLVED", action: "hide", handlerIdx: 1n, handlerMemo: "홍보글" },
    });
    expect(prisma.board.updateMany).toHaveBeenCalledWith({ where: { id: 10n }, data: { isHidden: true } });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: "report.hide_post", targetId: "10" }));
    expect(res).toMatchObject({ status: "RESOLVED", handledCount: 2 });
  });

  it("그 사이 다른 관리자가 먼저 처리했으면 409, 게시글 숨김·기록 없음", async () => {
    const { service, prisma, audit } = make();
    prisma.report.findMany.mockResolvedValue([{ id: 1n }]);
    prisma.report.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.resolveTargetReports("post", 10n, "hide", undefined, actor, undefined)).rejects.toMatchObject({
      status: 409,
    });
    expect(prisma.board.updateMany).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it("reject: REJECTED 로 바꾸고 게시글은 건드리지 않는다", async () => {
    const { service, prisma, audit } = make();
    prisma.report.findMany.mockResolvedValue([{ id: 1n }]);
    await service.resolveTargetReports("post", 10n, "reject", undefined, actor, undefined);

    expect(prisma.report.updateMany.mock.calls[0][0].data).toMatchObject({ status: "REJECTED", action: null });
    expect(prisma.board.updateMany).not.toHaveBeenCalled();
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: "report.reject_post" }));
  });
});

describe("AdminReportsService.getReportedTarget", () => {
  it("신고가 없는 게시글이면 404", async () => {
    const { service, prisma } = make();
    prisma.report.groupBy.mockResolvedValue([]);
    await expect(service.getReportedTarget("post", 10n, {})).rejects.toMatchObject({ status: 404 });
  });

  it("신고자 이름만 가리고 작성자 이름은 그대로 반환", async () => {
    const { service, prisma } = make();
    prisma.board.findUnique.mockResolvedValue({
      id: 10n, title: "제목", type: "review", content: "본문", imageUrl: null, viewCount: 3, isHidden: false,
      createdAt: new Date(), authorIdx: 7n, author: { name: "홍길동" }, _count: { comments: 1 },
    });
    prisma.report.count.mockResolvedValue(1);
    prisma.report.groupBy.mockResolvedValue([{ reasonCode: "spam", _count: { _all: 1 } }]);
    prisma.report.findMany.mockResolvedValue([
      { id: 1n, reporterIdx: 5n, reasonCode: "spam", detail: null, status: "RECEIVED", action: null, createdAt: new Date(), handledAt: null },
    ]);
    prisma.user.findMany.mockResolvedValue([{ idx: 5n, name: "김철수" }]);

    const res = await service.getReportedTarget("post", 10n, {});
    expect(res.author).toMatchObject({ idx: "7", name: "홍길동" });
    expect(res.reports.data[0]).toMatchObject({ reporterIdx: "5", reporterName: "김*수" });
    expect(res.status).toBe("pending");
  });
});

describe("댓글 신고 관리", () => {
  it("댓글 숨김: 댓글을 숨기고 게시글은 건드리지 않는다", async () => {
    const { service, prisma, audit } = make();
    prisma.report.findMany.mockResolvedValue([{ id: 3n }]);
    await service.resolveTargetReports("comment", 55n, "hide", undefined, actor, undefined);

    expect(prisma.report.findMany.mock.calls[0][0].where).toMatchObject({ targetType: { in: ["comment"] }, targetId: 55n });
    expect(prisma.comment.updateMany).toHaveBeenCalledWith({ where: { id: 55n }, data: { isHidden: true } });
    expect(prisma.board.updateMany).not.toHaveBeenCalled();
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: "report.hide_comment", targetType: "comment", targetId: "55" }),
    );
  });

  it("댓글 목록: 댓글 내용을 제목으로, 원글 정보를 함께 반환", async () => {
    const { service, prisma } = make();
    prisma.report.groupBy.mockImplementation((args: any) => {
      if (args.by.length === 2) return Promise.resolve([{ targetId: 55n, reasonCode: "abuse", _count: { _all: 2 } }]);
      if (args._count) return Promise.resolve([{ targetId: 55n, _count: { _all: 2 }, _max: { createdAt: new Date() } }]);
      return Promise.resolve([{ targetId: 55n }]);
    });
    prisma.comment.findMany.mockResolvedValue([
      { id: 55n, content: "나쁜 댓글", isHidden: false, board: { id: 10n, title: "원글", type: "free" } },
    ]);

    const res = await service.listReportedTargets("comment", {});
    expect(res.data[0]).toMatchObject({
      targetId: "55",
      kind: "comment",
      title: "나쁜 댓글",
      boardId: "10",
      boardTitle: "원글",
      status: "pending",
      reasons: [{ code: "abuse", count: 2 }],
    });
    expect(prisma.report.groupBy.mock.calls[0][0].where).toMatchObject({ targetType: { in: ["comment"] } });
  });

  it("댓글 검색은 내용으로 찾는다", async () => {
    const { service, prisma } = make();
    await service.listReportedTargets("comment", { q: "욕" });
    expect(prisma.comment.findMany.mock.calls[0][0].where.OR).toEqual([{ content: { contains: "욕" } }]);
    expect(prisma.board.findMany).not.toHaveBeenCalled();
  });
});

describe("AdminReportsService.getTargetReportStats — 하루 평균 처리 수", () => {
  // 2026-12-16(수) 10:00 KST
  const now = new Date("2026-12-16T01:00:00Z");

  function setup(handled: { targetId: bigint; handledAt: Date; status?: string; action?: string | null }[]) {
    const ctx = make();
    ctx.prisma.report.groupBy.mockResolvedValue([]);
    ctx.prisma.report.findMany.mockResolvedValue(
      handled.map((h) => ({ status: "RESOLVED", action: "hide", ...h })),
    );
    return ctx;
  }

  it("이번 주(월~수)는 3일로 나눈다 — 처리 단위는 대상+처리 시각", async () => {
    const t1 = new Date("2026-12-14T03:00:00Z");
    const t2 = new Date("2026-12-15T03:00:00Z");
    const { service } = setup([
      { targetId: 1n, handledAt: t1 },
      { targetId: 1n, handledAt: t1 }, // 같은 처리로 닫힌 신고 → 1건
      { targetId: 2n, handledAt: t2, status: "REJECTED", action: null },
      { targetId: 3n, handledAt: t2 },
    ]);
    const res = await service.getTargetReportStats("post", { period: "week" }, now);
    expect(res).toMatchObject({ handledTargets: 3, elapsedDays: 3, avgHandledPerDay: 1, hiddenTargets: 2, rejectedTargets: 1 });
  });

  it("오늘은 1일, 처리 없으면 0", async () => {
    const { service } = setup([]);
    const res = await service.getTargetReportStats("post", { period: "today" }, now);
    expect(res).toMatchObject({ handledTargets: 0, elapsedDays: 1, avgHandledPerDay: 0 });
  });

  it("이번 달은 1일부터 오늘까지(16일), 소수 첫째 자리 반올림", async () => {
    const { service } = setup(
      Array.from({ length: 5 }, (_, i) => ({ targetId: BigInt(i + 1), handledAt: new Date("2026-12-10T00:00:00Z") })),
    );
    const res = await service.getTargetReportStats("comment", { period: "month" }, now);
    expect(res.elapsedDays).toBe(16);
    expect(res.avgHandledPerDay).toBe(0.3); // 5 / 16 = 0.3125
  });
});

describe("AdminReportsController 권한", () => {
  const perm = (method: keyof AdminReportsController) =>
    Reflect.getMetadata(PERMISSIONS_KEY, AdminReportsController.prototype[method]);

  it("조회는 report:read, 처리는 report:resolve", () => {
    expect(perm("getStats")).toEqual(["report:read"]);
    expect(perm("listReportedPosts")).toEqual(["report:read"]);
    expect(perm("getReportedPost")).toEqual(["report:read"]);
    expect(perm("hidePost")).toEqual(["report:resolve"]);
    expect(perm("rejectPost")).toEqual(["report:resolve"]);
    expect(perm("listReportedComments")).toEqual(["report:read"]);
    expect(perm("getReportedComment")).toEqual(["report:read"]);
    expect(perm("hideComment")).toEqual(["report:resolve"]);
    expect(perm("rejectComment")).toEqual(["report:resolve"]);
  });
});
