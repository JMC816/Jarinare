import { AdminMenusService } from "./admin-menus.service";

function makeService(): AdminMenusService {
  const prisma = {} as any;
  const audit = { log: jest.fn() } as any;
  return new AdminMenusService(prisma, audit);
}

function computeAccess(
  service: AdminMenusService,
  readPermission: string | null,
  managePermission: string | null,
  permissions: string[],
) {
  return (service as any).computeAccess(readPermission, managePermission, permissions);
}

describe("AdminMenusService.computeAccess", () => {
  let service: AdminMenusService;

  beforeEach(() => {
    service = makeService();
  });

  describe("readPermission 있는 메뉴", () => {
    it("readPermission 보유 → read", () => {
      expect(computeAccess(service, "user:read", "user:suspend", ["user:read", "user:suspend"])).toBe("read");
    });

    it("readPermission 미보유 → none (managePermission 보유해도)", () => {
      expect(computeAccess(service, "user:read", "user:suspend", ["user:suspend"])).toBe("none");
    });

    it("readPermission 미보유, managePermission도 없음 → none", () => {
      expect(computeAccess(service, "user:read", null, [])).toBe("none");
    });

    it("권한 목록 비어있으면 → none", () => {
      expect(computeAccess(service, "dashboard:read", null, [])).toBe("none");
    });

    it("audit:read 보유 → read", () => {
      expect(computeAccess(service, "audit:read", null, ["audit:read"])).toBe("read");
    });
  });

  describe("readPermission null 메뉴 (board, notifications 등)", () => {
    it("managePermission 보유 → manage", () => {
      expect(computeAccess(service, null, "board:manage", ["board:manage"])).toBe("manage");
    });

    it("managePermission 미보유 → none", () => {
      expect(computeAccess(service, null, "board:manage", [])).toBe("none");
    });

    it("managePermission도 null → none", () => {
      expect(computeAccess(service, null, null, ["board:manage"])).toBe("none");
    });
  });
});
