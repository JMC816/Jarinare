import { CanActivate, ExecutionContext, INestApplication, ValidationPipe } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import { ThrottlerModule } from "@nestjs/throttler";
import request from "supertest";
import type { App } from "supertest/types";
import { AllExceptionsFilter } from "../common/filters/all-exceptions.filter";
import { AdminReportsController } from "./admin-reports.controller";
import { AdminReportsService } from "./admin-reports.service";
import { ReportsController } from "./reports.controller";
import { reportThrottleOptions } from "./report-throttle";

/** 전역 JwtAuthGuard 대신 — x-user 헤더의 idx 로 로그인한 것처럼 */
class FakeAuthGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    req.user = { idx: Number(req.headers["x-user"] ?? 1), role: "super_admin" };
    return true;
  }
}

/** 서비스만 대체하고 컨트롤러·파이프·예외 필터·횟수 제한은 실제 설정으로 확인 */
describe("신고 API (HTTP)", () => {
  let app: INestApplication<App>;
  const service = {
    createReport: jest.fn().mockResolvedValue({ id: "1" }),
    hideTargetReports: jest.fn().mockResolvedValue({}),
    resolveTargetReports: jest.fn().mockResolvedValue({}),
    revertTargetReports: jest.fn().mockResolvedValue({}),
  };
  const report = { targetType: "board", targetId: 1, reasonCode: "spam" };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot(reportThrottleOptions)],
      controllers: [ReportsController, AdminReportsController],
      providers: [
        { provide: AdminReportsService, useValue: service },
        { provide: APP_GUARD, useClass: FakeAuthGuard },
      ],
    }).compile();
    app = module.createNestApplication();
    app.useLogger(false);
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  afterAll(() => app.close());
  beforeEach(() => jest.clearAllMocks());

  it("신고 접수는 회원당 분당 5회 — 6번째는 429 TOO_MANY_REQUESTS, 다른 회원은 영향 없음", async () => {
    const post = (user: string) => request(app.getHttpServer()).post("/reports").set("x-user", user).send(report);
    for (let i = 0; i < 5; i++) expect((await post("100")).status).toBe(201);

    const blocked = await post("100");
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({
      statusCode: 429,
      code: "TOO_MANY_REQUESTS",
      message: "신고가 너무 잦습니다. 잠시 후 다시 시도해 주세요.",
    });
    expect(service.createReport).toHaveBeenCalledTimes(5);

    expect((await post("200")).status).toBe(201);
  });

  it.each(["hide", "reject", "unhide", "reopen"])("게시글 %s 은 처리 메모가 없으면 400", async (action) => {
    const res = await request(app.getHttpServer()).post(`/admin/reports/posts/10/${action}`).send({});
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
    expect(service.hideTargetReports).not.toHaveBeenCalled();
    expect(service.resolveTargetReports).not.toHaveBeenCalled();
    expect(service.revertTargetReports).not.toHaveBeenCalled();
  });

  it("숨김은 메모와 정지 종료일시를 서비스로 넘긴다", async () => {
    const body = { memo: " 홍보글 ", suspendUntil: "2099-01-01T00:00:00.000Z" };
    const res = await request(app.getHttpServer()).post("/admin/reports/comments/55/hide").send(body);
    expect(res.status).toBe(201);
    expect(service.hideTargetReports).toHaveBeenCalledWith(
      "comment",
      55n,
      expect.objectContaining({ memo: "홍보글", suspendUntil: body.suspendUntil }),
      expect.anything(),
      expect.anything(),
    );
  });

  it.each(["resolve", "reject"])("예전 단건 처리 API(/admin/reports/:id/%s)는 없음 → 404", async (action) => {
    const res = await request(app.getHttpServer()).post(`/admin/reports/1/${action}`).send({ memo: "x" });
    expect(res.status).toBe(404);
  });

  it("반려에는 정지 종료일시를 받지 않는다", async () => {
    const res = await request(app.getHttpServer())
      .post("/admin/reports/posts/10/reject")
      .send({ memo: "문제 없음", suspendUntil: "2099-01-01T00:00:00.000Z" });
    expect(res.status).toBe(400);
  });
});
