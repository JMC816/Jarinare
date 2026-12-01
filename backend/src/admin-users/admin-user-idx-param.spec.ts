import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import type { App } from "supertest/types";
import { AdminRolesController } from "../admin-roles/admin-roles.controller";
import { AdminRolesService } from "../admin-roles/admin-roles.service";
import { AllExceptionsFilter } from "../common/filters/all-exceptions.filter";
import { AdminUsersController } from "./admin-users.controller";
import { AdminUsersService } from "./admin-users.service";

const suspendBody = { until: "2099-01-01T00:00:00.000Z", reason: "사유" };

// [메서드, 경로, 호출되는 서비스 함수, 요청 본문]
const ROUTES = [
  ["get", (idx: string) => `/admin/users/${idx}`, "getUser", undefined],
  ["get", (idx: string) => `/admin/users/${idx}/points`, "listPointHistories", undefined],
  ["get", (idx: string) => `/admin/users/${idx}/boards`, "listBoards", undefined],
  ["get", (idx: string) => `/admin/users/${idx}/audit-logs`, "listAuditLogs", undefined],
  ["post", (idx: string) => `/admin/users/${idx}/suspend`, "suspendUser", suspendBody],
  ["post", (idx: string) => `/admin/users/${idx}/unsuspend`, "unsuspendUser", undefined],
  ["post", (idx: string) => `/admin/users/${idx}/force-logout`, "forceLogout", undefined],
  ["post", (idx: string) => `/admin/users/${idx}/points`, "adjustPoints", { amount: 1, reason: "사유" }],
  ["patch", (idx: string) => `/admin/users/${idx}/membership`, "updateMembership", { membershipTierId: null }],
  ["patch", (idx: string) => `/admin/users/${idx}/role`, "updateAdminRole", { roleId: 1 }],
  ["delete", (idx: string) => `/admin/admins/${idx}`, "removeAdmin", undefined],
] as const;

/** 서비스만 대체하고 컨트롤러·전역 파이프·예외 필터는 실제 서버와 같은 설정으로 확인 */
describe("회원 :idx 파라미터 검증", () => {
  let app: INestApplication<App>;
  const service = Object.fromEntries(
    ROUTES.map(([, , method]) => [method, jest.fn().mockResolvedValue({ success: true })]),
  );

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AdminUsersController, AdminRolesController],
      providers: [
        { provide: AdminUsersService, useValue: service },
        { provide: AdminRolesService, useValue: service },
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

  describe.each(ROUTES)("%s %s → %s", (verb, path, method, body) => {
    it.each(["abc", "1a", "1.5", "-1", "0x10", "%20", "9223372036854775808"])(
      "%s 이면 400 을 반환하고 처리하지 않는다",
      async (idx) => {
        const res = await request(app.getHttpServer())[verb](path(idx)).send(body);
        expect(res.status).toBe(400);
        expect(res.body).toEqual({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: "회원 번호가 올바르지 않습니다.",
        });
        expect(service[method]).not.toHaveBeenCalled();
      },
    );

    it.each(["12", "9223372036854775807"])("%s 이면 bigint 로 변환해 처리한다", async (idx) => {
      const res = await request(app.getHttpServer())[verb](path(idx)).send(body);
      expect(res.status).toBeLessThan(300);
      expect(service[method].mock.calls[0][0]).toBe(BigInt(idx));
    });
  });
});
