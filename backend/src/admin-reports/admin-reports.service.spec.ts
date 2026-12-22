import { AdminReportsService, periodStart } from "./admin-reports.service";
import { PERMISSIONS_KEY } from "../auth/decorators/permissions.decorator";
import { AdminReportsController } from "./admin-reports.controller";
import { ReportsController } from "./reports.controller";
import { ResolvePostReportsDto } from "./dto/admin-reports.dto";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { ThrottlerGuard } from "@nestjs/throttler";
import { GUARDS_METADATA } from "@nestjs/common/constants";

const actor = { idx: 1, email: "a@a.com", role: "super_admin" } as any;

function make(overrides: Record<string, any> = {}) {
  const prisma: any = {
    report: {
      groupBy: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      findFirst: jest.fn().mockResolvedValue(null),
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
    user: { findMany: jest.fn().mockResolvedValue([]), findUnique: jest.fn().mockResolvedValue(null) },
    adminAuditLog: { count: jest.fn().mockResolvedValue(0) },
    ...overrides,
  };
  // 인터랙티브 트랜잭션 — 콜백에 prisma 자신을 tx 로 넘긴다
  prisma.$transaction = jest.fn((fn: (tx: any) => unknown) => fn(prisma));
  const audit = { log: jest.fn() };
  const adminUsers = { suspendUser: jest.fn().mockResolvedValue({ success: true }) };
  const rolePermissions = { hasPermission: jest.fn().mockResolvedValue(true) };
  const service = new AdminReportsService(prisma, audit as any, adminUsers as any, rolePermissions as any);
  return { prisma, audit, service, adminUsers, rolePermissions };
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
    // 신고 대상 댓글 7 — 작성자 9 (신고자 3 아님)
    ctx.prisma.comment.findUnique.mockResolvedValue({ authorIdx: 9n });
    return ctx;
  }

  it("반려되지 않은 기존 신고만 중복으로 본다", async () => {
    const { prisma, service } = setup(null);
    await service.createReport(dto, 3n);
    expect(prisma.report.findFirst.mock.calls[0][0].where).toMatchObject({
      reporterIdx: 3n,
      targetType: { in: ["comment"] },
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

describe("AdminReportsService.createReport — 대상 확인", () => {
  function setup() {
    const ctx = make();
    ctx.prisma.report.create = jest.fn().mockResolvedValue({ id: 1n, reporterIdx: 3n, targetId: 7n, status: "RECEIVED" });
    return ctx;
  }
  const create = (service: AdminReportsService, targetType: string) =>
    service.createReport({ targetType, targetId: 7, reasonCode: "spam" }, 3n);

  it.each(["board", "review", "comment", "user"])("없는 %s 번호면 404, 저장하지 않음", async (type) => {
    const { service, prisma } = setup();
    await expect(create(service, type)).rejects.toMatchObject({ status: 404, code: "REPORT_TARGET_NOT_FOUND" });
    expect(prisma.report.create).not.toHaveBeenCalled();
  });

  it.each([
    ["board", "review", "review"],
    ["board", "REVIEW", "review"],
    ["review", "free", "board"],
    ["board", "free", "board"],
  ])("%s 로 %s 글을 신고하면 받아서 %s 로 저장 (인기 게시글에서 연 후기 등)", async (sent, boardType, stored) => {
    const { service, prisma } = setup();
    prisma.board.findUnique.mockResolvedValue({ type: boardType, authorIdx: 9n });
    await create(service, sent);
    expect(prisma.report.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ targetType: stored }) }),
    );
  });

  it("게시글 중복 확인은 board·review 를 함께 봄 — 같은 글을 종류만 바꿔 두 번 신고 불가", async () => {
    const { service, prisma } = setup();
    prisma.board.findUnique.mockResolvedValue({ type: "review", authorIdx: 9n });
    prisma.report.findFirst.mockResolvedValue({ status: "RECEIVED" });
    await expect(create(service, "board")).rejects.toMatchObject({ status: 409 });
    expect(prisma.report.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ targetType: { in: ["board", "review"] } }) }),
    );
    expect(prisma.report.create).not.toHaveBeenCalled();
  });

  it("댓글 중복 확인은 comment 만 봄", async () => {
    const { service, prisma } = setup();
    prisma.comment.findUnique.mockResolvedValue({ authorIdx: 9n });
    await create(service, "comment");
    expect(prisma.report.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ targetType: { in: ["comment"] } }) }),
    );
  });

  it.each([
    ["board", (p: any) => p.board.findUnique.mockResolvedValue({ type: "free", authorIdx: 9n, isHidden: true })],
    ["review", (p: any) => p.board.findUnique.mockResolvedValue({ type: "review", authorIdx: 9n, isHidden: true })],
    [
      "comment(숨긴 글의 댓글)",
      (p: any) => p.comment.findUnique.mockResolvedValue({ authorIdx: 9n, isHidden: false, board: { isHidden: true } }),
    ],
  ])("숨긴 글 %s 신고는 404 POST_HIDDEN, 저장하지 않음", async (label, arrange) => {
    const { service, prisma } = setup();
    arrange(prisma);
    const type = label.startsWith("comment") ? "comment" : label;
    await expect(create(service, type)).rejects.toMatchObject({
      status: 404,
      code: "POST_HIDDEN",
      message: "숨겨진 게시물입니다.",
    });
    expect(prisma.report.create).not.toHaveBeenCalled();
  });

  it("숨긴 댓글(글은 보임)은 409 '이미 처리된 대상입니다.', 저장하지 않음", async () => {
    const { service, prisma } = setup();
    prisma.comment.findUnique.mockResolvedValue({ authorIdx: 9n, isHidden: true, board: { isHidden: false } });
    await expect(create(service, "comment")).rejects.toMatchObject({ status: 409, message: "이미 처리된 대상입니다." });
    expect(prisma.report.create).not.toHaveBeenCalled();
  });

  it("탈퇴한 회원은 신고할 수 없음 (404)", async () => {
    const { service, prisma } = setup();
    prisma.user.findUnique.mockResolvedValue({ idx: 7n, status: "withdrawn" });
    await expect(create(service, "user")).rejects.toMatchObject({ status: 404 });
  });

  it.each([
    ["board", (p: any) => p.board.findUnique.mockResolvedValue({ type: "free", authorIdx: 3n })],
    ["review", (p: any) => p.board.findUnique.mockResolvedValue({ type: "review", authorIdx: 3n })],
    ["comment", (p: any) => p.comment.findUnique.mockResolvedValue({ authorIdx: 3n })],
    ["user", (p: any) => p.user.findUnique.mockResolvedValue({ idx: 3n, status: "active" })],
  ])("본인 %s 신고는 400 REPORT_SELF_NOT_ALLOWED", async (type, arrange) => {
    const { service, prisma } = setup();
    arrange(prisma);
    await expect(create(service, type)).rejects.toMatchObject({ status: 400, code: "REPORT_SELF_NOT_ALLOWED" });
    expect(prisma.report.create).not.toHaveBeenCalled();
  });

  it("남의 게시글이면 저장", async () => {
    const { service, prisma } = setup();
    prisma.board.findUnique.mockResolvedValue({ type: "free", authorIdx: 9n });
    await create(service, "board");
    expect(prisma.report.create).toHaveBeenCalled();
  });
});

describe("AdminReportsService.listReportedTargets (post)", () => {
  const groups = [
    { targetId: 10n, _count: { _all: 2 }, _max: { createdAt: new Date("2026-12-15T05:00:00Z") } },
    { targetId: 20n, _count: { _all: 5 }, _max: { createdAt: new Date("2026-12-15T01:00:00Z") } },
    { targetId: 30n, _count: { _all: 1 }, _max: { createdAt: new Date("2026-12-15T09:00:00Z") } },
  ];

  /** pendingIds: 미처리 대상, oldest: 대상별 가장 오래된 미처리 신고 시각 */
  function setup(pendingIds: bigint[], oldest: Record<string, string> = {}) {
    const ctx = make();
    ctx.prisma.report.groupBy.mockImplementation((args: any) => {
      if (args.by.length === 2) return Promise.resolve([]); // 사유별 집계
      if (args._count) return Promise.resolve(groups);
      return Promise.resolve(
        pendingIds.map((targetId) => ({
          targetId,
          _min: { createdAt: oldest[targetId.toString()] ? new Date(oldest[targetId.toString()]) : null },
        })),
      );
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

  it("오래 기다린 순: 가장 오래된 미처리 신고가 먼저, 미처리 없는 대상은 뒤", async () => {
    const { service, prisma } = setup([10n, 20n], {
      "10": "2026-12-10T00:00:00Z", // 6일 전부터 대기
      "20": "2026-12-14T00:00:00Z",
    });
    const res = await service.listReportedTargets("post", { status: "all", sort: "waiting" });
    expect(res.data.map((p) => p.targetId)).toEqual(["10", "20", "30"]);
    const pendingCall = prisma.report.groupBy.mock.calls.find((c: any) => c[0]._min);
    expect(pendingCall[0].where.status).toEqual({ in: ["RECEIVED", "REVIEWING"] });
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
    await expect(service.resolveTargetReports("post", 10n, "hide", "메모", actor, undefined)).rejects.toMatchObject({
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
    await expect(service.resolveTargetReports("post", 10n, "hide", "메모", actor, undefined)).rejects.toMatchObject({
      status: 409,
    });
    expect(prisma.board.updateMany).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it("reject: REJECTED 로 바꾸고 게시글은 건드리지 않는다", async () => {
    const { service, prisma, audit } = make();
    prisma.report.findMany.mockResolvedValue([{ id: 1n }]);
    await service.resolveTargetReports("post", 10n, "reject", "메모", actor, undefined);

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
    await service.resolveTargetReports("comment", 55n, "hide", "메모", actor, undefined);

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

describe("ResolvePostReportsDto — 처리 메모 필수", () => {
  const errorsOf = async (body: object) =>
    (await validate(plainToInstance(ResolvePostReportsDto, body))).map((e) => e.property);

  it.each([[{}], [{ memo: "" }], [{ memo: "   " }]])("메모가 없거나 공백뿐이면 거부: %j", async (body) => {
    expect(await errorsOf(body)).toEqual(["memo"]);
  });

  it("앞뒤 공백을 지운 메모는 통과", async () => {
    const dto = plainToInstance(ResolvePostReportsDto, { memo: "  홍보글  " });
    expect(await validate(dto)).toEqual([]);
    expect(dto.memo).toBe("홍보글");
  });

  it("500자를 넘으면 거부", async () => {
    expect(await errorsOf({ memo: "가".repeat(501) })).toEqual(["memo"]);
  });
});

describe("AdminReportsService.hideTargetReports — 작성자 정지", () => {
  const until = "2099-01-01T00:00:00.000Z";

  it("suspendUntil 이 없으면 정지하지 않고 숨김만 한다", async () => {
    const { service, prisma, adminUsers } = make();
    prisma.report.findMany.mockResolvedValue([{ id: 1n }]);
    const res = await service.hideTargetReports("post", 10n, { memo: "홍보글" }, actor, undefined);
    expect(adminUsers.suspendUser).not.toHaveBeenCalled();
    expect(res).toMatchObject({ status: "RESOLVED", suspendedAuthorIdx: null });
  });

  it("작성자를 회원 관리 suspendUser 로 정지한 뒤 숨긴다 — 사유는 처리 메모", async () => {
    const { service, prisma, adminUsers, rolePermissions } = make();
    prisma.report.count.mockResolvedValue(1);
    prisma.report.findMany.mockResolvedValue([{ id: 1n }]);
    prisma.board.findUnique.mockResolvedValue({ authorIdx: 7n });
    const res = await service.hideTargetReports("post", 10n, { memo: "홍보글", suspendUntil: until }, actor, "1.1.1.1");

    expect(rolePermissions.hasPermission).toHaveBeenCalledWith("super_admin", "user:suspend");
    expect(adminUsers.suspendUser).toHaveBeenCalledWith(7n, { until, reason: "홍보글" }, actor, "1.1.1.1");
    expect(adminUsers.suspendUser.mock.invocationCallOrder[0]).toBeLessThan(
      prisma.report.updateMany.mock.invocationCallOrder[0],
    );
    expect(res).toMatchObject({ suspendedAuthorIdx: "7" });
  });

  it("댓글이면 댓글 작성자를 정지", async () => {
    const { service, prisma, adminUsers } = make();
    prisma.report.count.mockResolvedValue(1);
    prisma.report.findMany.mockResolvedValue([{ id: 1n }]);
    prisma.comment.findUnique.mockResolvedValue({ authorIdx: 8n });
    await service.hideTargetReports("comment", 55n, { memo: "욕설", suspendUntil: until }, actor, undefined);
    expect(adminUsers.suspendUser.mock.calls[0][0]).toBe(8n);
  });

  it("user:suspend 권한이 없으면 403, 정지·숨김 모두 안 함", async () => {
    const { service, prisma, adminUsers, rolePermissions } = make();
    prisma.report.count.mockResolvedValue(1);
    rolePermissions.hasPermission.mockResolvedValue(false);
    await expect(
      service.hideTargetReports("post", 10n, { memo: "홍보글", suspendUntil: until }, actor, undefined),
    ).rejects.toMatchObject({ status: 403 });
    expect(adminUsers.suspendUser).not.toHaveBeenCalled();
    expect(prisma.report.updateMany).not.toHaveBeenCalled();
  });

  it("정지가 실패하면(자기 자신·어드민 계정 등) 숨기지 않는다", async () => {
    const { service, prisma, adminUsers } = make();
    prisma.report.count.mockResolvedValue(1);
    prisma.board.findUnique.mockResolvedValue({ authorIdx: 1n });
    adminUsers.suspendUser.mockRejectedValue(Object.assign(new Error("자기 자신"), { status: 403 }));
    await expect(
      service.hideTargetReports("post", 10n, { memo: "홍보글", suspendUntil: until }, actor, undefined),
    ).rejects.toMatchObject({ status: 403 });
    expect(prisma.report.updateMany).not.toHaveBeenCalled();
  });

  it("처리할 신고가 없으면 정지하지 않고 409", async () => {
    const { service, adminUsers } = make();
    await expect(
      service.hideTargetReports("post", 10n, { memo: "홍보글", suspendUntil: until }, actor, undefined),
    ).rejects.toMatchObject({ status: 409 });
    expect(adminUsers.suspendUser).not.toHaveBeenCalled();
  });

  it("정지 사유 칸(255자)보다 긴 메모면 400", async () => {
    const { service, prisma, adminUsers } = make();
    prisma.report.count.mockResolvedValue(1);
    await expect(
      service.hideTargetReports("post", 10n, { memo: "가".repeat(256), suspendUntil: until }, actor, undefined),
    ).rejects.toMatchObject({ status: 400 });
    expect(adminUsers.suspendUser).not.toHaveBeenCalled();
  });
});

describe("AdminReportsService.revertTargetReports — 숨김 해제 / 다시 검토", () => {
  const handledAt = new Date("2026-12-20T01:00:00Z");
  const hiddenBatch = { status: "RESOLVED", action: "hide", handlerIdx: 3n, handlerMemo: "홍보글", handledAt };
  const rejectedBatch = { status: "REJECTED", action: null, handlerIdx: 3n, handlerMemo: "문제 없음", handledAt };

  it("unhide: 숨김 묶음을 반려로 바꾸고 게시글을 다시 노출", async () => {
    const { service, prisma, audit } = make();
    prisma.report.findFirst.mockResolvedValue(hiddenBatch);
    prisma.board.findUnique.mockResolvedValue({ isHidden: true });
    const res = await service.revertTargetReports("post", 10n, "unhide", "오판", actor, undefined);

    expect(prisma.report.updateMany.mock.calls[0][0]).toMatchObject({
      where: { targetId: 10n, status: "RESOLVED", action: "hide", handledAt },
      data: { status: "REJECTED", action: null, handlerIdx: 1n, handlerMemo: "오판" },
    });
    expect(prisma.board.updateMany).toHaveBeenCalledWith({ where: { id: 10n }, data: { isHidden: false } });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: "report.unhide_post", reason: "오판" }));
    expect(res).toMatchObject({ mode: "unhide", revertedCount: 2 });
  });

  it("unhide: 숨김 뒤 새 신고를 반려해 마지막 처리가 반려여도, 마지막 숨김 묶음을 찾아 해제한다", async () => {
    const { service, prisma } = make();
    prisma.board.findUnique.mockResolvedValue({ isHidden: true });
    prisma.report.findFirst.mockResolvedValue(hiddenBatch);
    await service.revertTargetReports("post", 10n, "unhide", "오판", actor, undefined);
    expect(prisma.report.findFirst.mock.calls[0][0].where).toMatchObject({ status: "RESOLVED", action: "hide" });
    expect(prisma.board.updateMany).toHaveBeenCalledWith({ where: { id: 10n }, data: { isHidden: false } });
  });

  it("unhide: 숨김 상태가 아니면(이미 노출·삭제됨) 409", async () => {
    const { service, prisma } = make();
    prisma.report.findFirst.mockResolvedValue(hiddenBatch);
    for (const state of [{ isHidden: false }, null]) {
      prisma.board.findUnique.mockResolvedValue(state);
      await expect(service.revertTargetReports("post", 10n, "unhide", "x", actor, undefined)).rejects.toMatchObject({
        status: 409,
      });
    }
    expect(prisma.report.updateMany).not.toHaveBeenCalled();
  });

  it("unhide: 신고 처리로 숨긴 적이 없으면(게시판 관리에서 숨김) 409", async () => {
    const { service, prisma } = make();
    prisma.board.findUnique.mockResolvedValue({ isHidden: true });
    await expect(service.revertTargetReports("post", 10n, "unhide", "x", actor, undefined)).rejects.toMatchObject({
      status: 409,
      message: "신고 처리로 숨긴 대상이 아닙니다.",
    });
    expect(prisma.report.updateMany).not.toHaveBeenCalled();
  });

  it("reopen: 숨김 묶음을 미처리로 되돌리고 처리자 정보를 지우며 게시글도 다시 노출", async () => {
    const { service, prisma } = make();
    prisma.report.findFirst.mockResolvedValue(hiddenBatch);
    await service.revertTargetReports("post", 10n, "reopen", "재검토", actor, undefined);
    expect(prisma.report.updateMany.mock.calls[0][0].data).toEqual({
      status: "RECEIVED", action: null, handlerIdx: null, handlerMemo: null, handledAt: null,
    });
    expect(prisma.board.updateMany).toHaveBeenCalledWith({ where: { id: 10n }, data: { isHidden: false } });
  });

  it("reopen: 반려 묶음이면 신고만 되돌리고 댓글은 건드리지 않음", async () => {
    const { service, prisma } = make();
    prisma.report.findFirst.mockResolvedValue(rejectedBatch);
    await service.revertTargetReports("comment", 55n, "reopen", "재검토", actor, undefined);
    expect(prisma.report.updateMany).toHaveBeenCalled();
    expect(prisma.comment.updateMany).not.toHaveBeenCalled();
  });

  it("미처리 신고가 있으면 409", async () => {
    const { service, prisma } = make();
    prisma.report.count.mockResolvedValue(1);
    prisma.report.findFirst.mockResolvedValue(hiddenBatch);
    await expect(service.revertTargetReports("post", 10n, "reopen", "x", actor, undefined)).rejects.toMatchObject({
      status: 409,
    });
  });

  it("처리 내역이 없으면 409", async () => {
    const { service } = make();
    await expect(service.revertTargetReports("post", 10n, "reopen", "x", actor, undefined)).rejects.toMatchObject({
      status: 409,
    });
  });

  it("그 사이 다른 관리자가 바꿨으면 409, 노출·기록 없음", async () => {
    const { service, prisma, audit } = make();
    prisma.report.findFirst.mockResolvedValue(hiddenBatch);
    prisma.board.findUnique.mockResolvedValue({ isHidden: true });
    prisma.report.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.revertTargetReports("post", 10n, "unhide", "x", actor, undefined)).rejects.toMatchObject({
      status: 409,
    });
    expect(prisma.board.updateMany).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });
});

describe("AdminReportsService.getReportedTarget — 마지막 처리 정보", () => {
  it("처리 메모·처리한 관리자·처리 일시·건수를 반환", async () => {
    const { service, prisma } = make();
    const handledAt = new Date("2026-12-20T01:00:00Z");
    prisma.report.count.mockResolvedValue(2);
    prisma.report.groupBy.mockResolvedValue([]);
    prisma.report.findFirst.mockResolvedValue({
      status: "RESOLVED", action: "hide", handlerIdx: 3n, handlerMemo: "홍보글", handledAt,
    });
    prisma.user.findUnique.mockResolvedValue({ name: "운영자" });
    const res = await service.getReportedTarget("post", 10n, {});
    expect(res.lastHandling).toEqual({
      status: "RESOLVED", action: "hide", memo: "홍보글", handlerIdx: "3", handlerName: "운영자", handledAt, count: 2,
    });
  });
});

describe("AdminReportsService.getReportedTarget — 숨김 해제 가능 여부(canUnhide)", () => {
  const hiddenBoard = {
    id: 10n, title: "제목", type: "free", content: "본문", imageUrl: null, viewCount: 0, isHidden: true,
    createdAt: new Date(), authorIdx: 7n, author: { name: "홍길동" }, _count: { comments: 0 },
  };
  // count 호출 순서: 전체 · 미처리 · 숨김 처리 기록 · (작성자 신고 수)
  function setup(board: unknown, counts: { pending: number; hide: number }) {
    const ctx = make();
    ctx.prisma.board.findUnique.mockResolvedValue(board);
    ctx.prisma.report.groupBy.mockResolvedValue([]);
    ctx.prisma.report.count.mockImplementation(({ where }: any) => {
      if (where.action === "hide") return Promise.resolve(counts.hide);
      if (where.status?.in) return Promise.resolve(counts.pending);
      return Promise.resolve(1);
    });
    return ctx;
  }

  it("신고 처리로 숨겼고 미처리 신고가 없으면 true", async () => {
    const { service } = setup(hiddenBoard, { pending: 0, hide: 1 });
    expect((await service.getReportedTarget("post", 10n, {})).canUnhide).toBe(true);
  });

  it("반려 후 게시판 관리로만 숨긴 글이면 false (상태는 숨김)", async () => {
    const { service } = setup(hiddenBoard, { pending: 0, hide: 0 });
    const res = await service.getReportedTarget("post", 10n, {});
    expect(res.status).toBe("hidden");
    expect(res.canUnhide).toBe(false);
  });

  it("미처리 신고가 있거나, 숨김 상태가 아니거나, 삭제됐으면 false", async () => {
    let ctx = setup(hiddenBoard, { pending: 1, hide: 1 });
    expect((await ctx.service.getReportedTarget("post", 10n, {})).canUnhide).toBe(false);
    ctx = setup({ ...hiddenBoard, isHidden: false }, { pending: 0, hide: 1 });
    expect((await ctx.service.getReportedTarget("post", 10n, {})).canUnhide).toBe(false);
    ctx = setup(null, { pending: 0, hide: 1 });
    expect((await ctx.service.getReportedTarget("post", 10n, {})).canUnhide).toBe(false);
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
    expect(perm("unhidePost")).toEqual(["report:resolve"]);
    expect(perm("reopenPost")).toEqual(["report:resolve"]);
    expect(perm("unhideComment")).toEqual(["report:resolve"]);
    expect(perm("reopenComment")).toEqual(["report:resolve"]);
  });
});

describe("ReportsController — 신고 접수 횟수 제한", () => {
  it("신고 접수에 ThrottlerGuard 가 걸려 있다", () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, ReportsController.prototype.create)).toEqual([ThrottlerGuard]);
  });
});
