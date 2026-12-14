import { Body, Controller, Get, Param, Patch, Post, Req } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Request } from "express";
import { Permissions } from "../auth/decorators/permissions.decorator";
import type { AuthUser } from "../auth/interfaces/auth-user.interface";
import { AdminMenusService } from "./admin-menus.service";
import { CreateMenuDto, UpdateMenuDto } from "./dto/admin-menus.dto";

@ApiBearerAuth()
@ApiTags("Admin - 메뉴")
@Controller("admin/menus")
export class AdminMenusController {
  constructor(private readonly adminMenus: AdminMenusService) {}

  @Post()
  @ApiOperation({ summary: "메뉴 생성" })
  @Permissions("admin:manage")
  createMenu(@Body() dto: CreateMenuDto, @Req() req: Request & { user: AuthUser }) {
    return this.adminMenus.createMenu(dto, req.user, req.ip);
  }

  @Get("me")
  @ApiOperation({ summary: "내 메뉴 트리 — 사이드바용, 접근 가능한 메뉴만 반환" })
  getMyMenus(@Req() req: Request & { user: AuthUser }) {
    return this.adminMenus.getMyMenus(req.user);
  }

  @Get("role/:roleId")
  @ApiOperation({ summary: "역할별 메뉴 접근 레벨 — 권한 편집 화면용" })
  @Permissions("admin:manage")
  getMenusForRole(@Param("roleId") roleId: string) {
    return this.adminMenus.getMenusForRole(BigInt(roleId));
  }

  @Get()
  @ApiOperation({ summary: "전체 메뉴 목록 (접근 레벨 없음) — 메뉴 설정 화면용" })
  @Permissions("admin:manage")
  getAllMenus() {
    return this.adminMenus.getAllMenus();
  }

  @Patch(":id")
  @ApiOperation({ summary: "메뉴 설정 수정 — 이름·아이콘·순서·사용여부" })
  @Permissions("admin:manage")
  updateMenu(
    @Param("id") id: string,
    @Body() dto: UpdateMenuDto,
    @Req() req: Request & { user: AuthUser },
  ) {
    return this.adminMenus.updateMenu(Number(id), dto, req.user, req.ip);
  }
}
