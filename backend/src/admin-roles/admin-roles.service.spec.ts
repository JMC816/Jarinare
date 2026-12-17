import { AdminRolesService } from "./admin-roles.service";
import { isAssignablePermission } from "../auth/permission.types";

const actor = { idx: 1, email: "a@a.com", role: "super_admin", adminRoleCode: "SUPER_ADMIN" } as any;

function setup(code: string) {
  const prisma: any = {
    adminRole: {
      findUnique: jest.fn().mockResolvedValue({ id: 1n, code, name: code, permissions: [] }),
      update: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 1n, code, name: code, ...data })),
    },
  };
  const rolePermissions = { invalidate: jest.fn() };
  const service = new AdminRolesService(prisma, { log: jest.fn() } as any, rolePermissions as any);
  return { prisma, service };
}

describe("AdminRolesService.updateRole", () => {
  it("SUPER_ADMIN 도 권한을 바꿀 수 있고 admin:manage 는 항상 유지한다", async () => {
    const { prisma, service } = setup("SUPER_ADMIN");
    await service.updateRole(1n, { permissions: ["report:read"] }, actor, undefined);
    expect(prisma.adminRole.update.mock.calls[0][0].data.permissions).toEqual(["report:read", "admin:manage"]);
  });

  it("SUPER_ADMIN 이름 변경은 거부한다", async () => {
    const { service } = setup("SUPER_ADMIN");
    await expect(service.updateRole(1n, { name: "최고" }, actor, undefined)).rejects.toMatchObject({ status: 403 });
  });

  it("다른 역할은 보낸 권한 그대로 저장한다", async () => {
    const { prisma, service } = setup("CS");
    await service.updateRole(1n, { permissions: ["report:read"] }, actor, undefined);
    expect(prisma.adminRole.update.mock.calls[0][0].data.permissions).toEqual(["report:read"]);
  });
});

describe("역할 권한 검증", () => {
  it.each([
    ["report:read", true],
    ["menu:21", true],
    ["menu:abc", false],
    ["reports:manage", false],
    [123, false],
  ])("%p → %p", (value, expected) => {
    expect(isAssignablePermission(value)).toBe(expected);
  });
});
