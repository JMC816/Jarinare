import { ForbiddenException, HttpStatus, Injectable } from "@nestjs/common";
import { AppException } from "../common/errors/app.exception";
import { ErrorCode } from "../common/errors/error-code";
import { AuditService } from "../audit/audit.service";
import { PrismaService } from "../prisma/prisma.service";
import type { AuthUser } from "../auth/interfaces/auth-user.interface";
import type { CreateMenuDto, UpdateMenuDto } from "./dto/admin-menus.dto";
import { menuPermission } from "../auth/permission.types";

export type AccessLevel = "none" | "read" | "manage";

export interface MenuTreeItem {
  id: number;
  code: string;
  name: string;
  path: string;
  icon: string | null;
  sortOrder: number;
  isActive: boolean;
  readPermission: string | null;
  managePermission: string | null;
  access: AccessLevel;
  children: MenuTreeItem[];
}

@Injectable()
export class AdminMenusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private computeAccess(
    readPermission: string | null,
    managePermission: string | null,
    permissions: string[],
  ): AccessLevel {
    if (readPermission !== null) {
      // readPermission 이 있는 메뉴: 조회 권한 하나로만 보임 여부 결정
      return permissions.includes(readPermission) ? "read" : "none";
    }
    // readPermission 이 없는 메뉴(admin-roles 등): managePermission 으로 판단
    if (managePermission && permissions.includes(managePermission)) return "manage";
    return "none";
  }

  private buildTree(
    rows: Array<{
      id: number; code: string; name: string; path: string;
      icon: string | null; sortOrder: number; isActive: boolean;
      parentId: number | null; readPermission: string | null; managePermission: string | null;
    }>,
    permissions: string[],
    onlyVisible = false,
  ): MenuTreeItem[] {
    const map = new Map<number, MenuTreeItem>();
    const roots: MenuTreeItem[] = [];

    for (const row of rows) {
      map.set(row.id, {
        id: row.id,
        code: row.code,
        name: row.name,
        path: row.path,
        icon: row.icon,
        sortOrder: row.sortOrder,
        isActive: row.isActive,
        readPermission: row.readPermission,
        managePermission: row.managePermission,
        access: this.computeAccess(row.readPermission, row.managePermission, permissions),
        children: [],
      });
    }

    for (const row of rows) {
      const item = map.get(row.id)!;
      if (row.parentId != null && map.has(row.parentId)) {
        map.get(row.parentId)!.children.push(item);
      } else {
        roots.push(item);
      }
    }

    if (!onlyVisible) return roots;

    const filter = (items: MenuTreeItem[]): MenuTreeItem[] =>
      items
        .map((item) => ({ ...item, children: filter(item.children) }))
        .filter((item) => item.access !== "none" || item.children.length > 0);

    return filter(roots);
  }

  private async resolvePermissions(roleCode: string): Promise<string[]> {
    const role = await this.prisma.adminRole.findUnique({ where: { code: roleCode } });
    if (!role) return [];
    return Array.isArray(role.permissions)
      ? (role.permissions as string[])
      : (JSON.parse(role.permissions as string) as string[]);
  }

  private applyMenuOrder(tree: MenuTreeItem[], menuOrder: unknown): MenuTreeItem[] {
    if (!menuOrder) return tree;
    const ids: number[] = Array.isArray(menuOrder)
      ? (menuOrder as number[])
      : (JSON.parse(menuOrder as string) as number[]);
    const orderMap = new Map(ids.map((id, i) => [id, i]));
    // 상위·하위 모두 menuOrder 순서로 정렬. menuOrder 에 없는 메뉴는 뒤로 가며
    // 안정 정렬이라 기존 sortOrder 순서를 유지한다 (상위만 담긴 예전 menuOrder 호환).
    const sortLevel = (items: MenuTreeItem[]): MenuTreeItem[] =>
      [...items]
        .sort((a, b) => (orderMap.get(a.id) ?? Infinity) - (orderMap.get(b.id) ?? Infinity))
        .map((item) => ({ ...item, children: sortLevel(item.children) }));
    return sortLevel(tree);
  }

  async getMyMenus(user: AuthUser): Promise<MenuTreeItem[]> {
    if (!user.adminRoleCode) {
      throw new ForbiddenException("어드민 권한이 없습니다.");
    }
    const role = await this.prisma.adminRole.findUnique({ where: { code: user.adminRoleCode } });
    const permissions = role
      ? Array.isArray(role.permissions)
        ? (role.permissions as string[])
        : (JSON.parse(role.permissions as string) as string[])
      : [];
    const rows = await this.prisma.adminMenu.findMany({
      where: { isActive: true },
      orderBy: [{ parentId: "asc" }, { sortOrder: "asc" }],
    });
    const tree = this.buildTree(rows, permissions, true);
    return this.applyMenuOrder(tree, role?.menuOrder);
  }

  async getMenusForRole(roleId: bigint): Promise<MenuTreeItem[]> {
    const role = await this.prisma.adminRole.findUnique({ where: { id: roleId } });
    const permissions = role
      ? Array.isArray(role.permissions)
        ? (role.permissions as string[])
        : (JSON.parse(role.permissions as string) as string[])
      : [];
    const rows = await this.prisma.adminMenu.findMany({
      orderBy: [{ parentId: "asc" }, { sortOrder: "asc" }],
    });
    const tree = this.buildTree(rows, permissions, false);
    return this.applyMenuOrder(tree, role?.menuOrder);
  }

  async getAllMenus(): Promise<MenuTreeItem[]> {
    const rows = await this.prisma.adminMenu.findMany({
      orderBy: [{ parentId: "asc" }, { sortOrder: "asc" }],
    });
    return this.buildTree(rows, [], false);
  }

  async updateMenu(
    id: number,
    dto: UpdateMenuDto,
    actor: AuthUser,
    ip: string | undefined,
  ) {
    const menu = await this.prisma.adminMenu.findUnique({ where: { id } });
    if (!menu) {
      throw new AppException(ErrorCode.NOT_FOUND, "메뉴를 찾을 수 없습니다.", HttpStatus.NOT_FOUND);
    }

    const before = { name: menu.name, icon: menu.icon, sortOrder: menu.sortOrder, isActive: menu.isActive };
    const updated = await this.prisma.adminMenu.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.path !== undefined && { path: dto.path }),
        ...(dto.icon !== undefined && { icon: dto.icon }),
        ...(dto.sortOrder !== undefined && { sortOrder: dto.sortOrder }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        ...(dto.parentId !== undefined && { parentId: dto.parentId }),
        ...(dto.readPermission !== undefined && { readPermission: dto.readPermission }),
        ...(dto.managePermission !== undefined && { managePermission: dto.managePermission }),
      },
    });

    this.audit.log({
      actorIdx: actor.idx,
      action: "admin_menu.update",
      targetType: "admin_menu",
      targetId: id.toString(),
      before,
      after: { name: updated.name, icon: updated.icon, sortOrder: updated.sortOrder, isActive: updated.isActive },
      ip,
    });

    return updated;
  }

  async createMenu(dto: CreateMenuDto, actor: AuthUser, ip: string | undefined) {
    const siblings = await this.prisma.adminMenu.findMany({
      where: { parentId: dto.parentId ?? null },
      select: { sortOrder: true },
    });
    const nextOrder = siblings.length
      ? Math.max(...siblings.map((s) => s.sortOrder)) + 1
      : 0;

    const code = dto.path.replace(/^\//, "").replace(/\//g, "-") || dto.name;

    // 조회 권한 미지정 시 메뉴 전용 권한(menu:<id>)을 만든다
    // — 역할별 권한 체크박스가 이 값을 역할에 넣고 빼므로, 없으면 체크해도 저장되지 않음
    const menu = await this.prisma.$transaction(async (tx) => {
      const created = await tx.adminMenu.create({
        data: {
          name: dto.name,
          path: dto.path,
          code,
          icon: dto.icon ?? null,
          parentId: dto.parentId ?? null,
          sortOrder: nextOrder,
          readPermission: dto.readPermission ?? null,
          // 등록된 권한만 허용 — 임의로 만든 "xxx:manage" 는 역할에 저장할 수 없음
          managePermission: dto.managePermission ?? null,
        },
      });
      if (created.readPermission) return created;
      return tx.adminMenu.update({
        where: { id: created.id },
        data: { readPermission: menuPermission(created.id) },
      });
    });

    this.audit.log({
      actorIdx: actor.idx,
      action: "admin_menu.create",
      targetType: "admin_menu",
      targetId: menu.id.toString(),
      after: { name: menu.name, path: menu.path, parentId: menu.parentId },
      ip,
    });

    return menu;
  }
}
