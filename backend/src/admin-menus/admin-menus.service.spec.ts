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

describe("AdminMenusService.createMenu 메뉴 전용 권한", () => {
  const actor = { idx: 1, email: "a@a.com", role: "super_admin" } as any;

  function setup() {
    const prisma: any = {
      adminMenu: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 21, ...data })),
        update: jest.fn().mockImplementation(({ where, data }: any) =>
          Promise.resolve({ id: where.id, name: "신고관리", path: "/admin/reports", parentId: null, ...data }),
        ),
      },
    };
    prisma.$transaction = jest.fn((fn: (tx: any) => unknown) => fn(prisma));
    const service = new AdminMenusService(prisma, { log: jest.fn() } as any);
    return { prisma, service };
  }

  it("조회 권한 미지정 시 menu:<id> 를 부여하고 임의 manage 권한은 만들지 않는다", async () => {
    const { prisma, service } = setup();
    const menu = await service.createMenu({ name: "신고관리", path: "/admin/reports" }, actor, undefined);
    expect(prisma.adminMenu.create.mock.calls[0][0].data).toMatchObject({ readPermission: null, managePermission: null });
    expect(prisma.adminMenu.update).toHaveBeenCalledWith({ where: { id: 21 }, data: { readPermission: "menu:21" } });
    expect(menu.readPermission).toBe("menu:21");
  });

  it("조회 권한을 지정하면 그대로 쓴다", async () => {
    const { prisma, service } = setup();
    await service.createMenu({ name: "신고관리", path: "/admin/reports", readPermission: "report:read" }, actor, undefined);
    expect(prisma.adminMenu.create.mock.calls[0][0].data.readPermission).toBe("report:read");
    expect(prisma.adminMenu.update).not.toHaveBeenCalled();
  });

  it("새 메뉴는 어떤 역할에도 체크되지 않은 상태 — 권한을 넣으면 보인다", () => {
    const service = makeService();
    expect(computeAccess(service, "menu:21", null, ["report:read"])).toBe("none");
    expect(computeAccess(service, "menu:21", null, ["report:read", "menu:21"])).toBe("read");
  });
});

describe("AdminMenusService.applyMenuOrder 하위 메뉴 순서", () => {
  const node = (id: number, children: any[] = []) => ({ id, children }) as any;
  const ids = (items: any[]): any[] => items.map((m) => [m.id, ids(m.children)]);
  const apply = (tree: any[], order: unknown) =>
    (makeService() as any).applyMenuOrder(tree, order);

  it("menuOrder 에 담긴 순서대로 상위·하위 모두 정렬한다", () => {
    const tree = [node(1, [node(11), node(12), node(13)]), node(2)];
    expect(ids(apply(tree, [2, 1, 13, 11, 12]))).toEqual([
      [2, []],
      [1, [[13, []], [11, []], [12, []]]],
    ]);
  });

  it("상위만 담긴 예전 menuOrder 는 하위 메뉴 기존 순서를 유지한다", () => {
    const tree = [node(1, [node(11), node(12)]), node(2)];
    expect(ids(apply(tree, [2, 1]))).toEqual([
      [2, []],
      [1, [[11, []], [12, []]]],
    ]);
  });
});
