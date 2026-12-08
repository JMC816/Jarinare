import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Request } from "express";
import { Permissions } from "../auth/decorators/permissions.decorator";
import type { AuthUser } from "../auth/interfaces/auth-user.interface";
import { parseUserIdxParam } from "../common/helpers/parse-user-idx";
import { AdminUsersService } from "./admin-users.service";
import {
  AdminUserListQueryDto,
  AdminUserHistoryQueryDto,
  AdjustPointDto,
  SuspendUserDto,
  UpdateMembershipDto,
} from "./dto/admin-users.dto";

@ApiBearerAuth()
@ApiTags("Admin - 회원 관리")
@Controller("admin/users")
export class AdminUsersController {
  constructor(private readonly adminUsers: AdminUsersService) {}

  @Get()
  @ApiOperation({ summary: "회원 목록 조회 (마스킹)" })
  @Permissions("user:read")
  listUsers(@Query() query: AdminUserListQueryDto) {
    return this.adminUsers.listUsers(query);
  }

  @Get(":idx")
  @ApiOperation({ summary: "회원 상세 조회 (기본: 마스킹, ?full=1&field=name|email: 해당 항목만 원문 + 감사로그)" })
  @Permissions("user:read")
  getUser(
    @Param("idx") idx: string,
    @Query("full") full: string | undefined,
    @Query("field") field: string | undefined,
    @Req() req: Request & { user: AuthUser },
  ) {
    const ip = req.ip;
    return this.adminUsers.getUser(parseUserIdxParam(idx), req.user, ip, full === "1", field);
  }

  @Get(":idx/points")
  @ApiOperation({ summary: "회원 포인트 적립·차감 이력 조회" })
  @Permissions("user:read")
  listPointHistories(@Param("idx") idx: string, @Query() query: AdminUserHistoryQueryDto) {
    return this.adminUsers.listPointHistories(parseUserIdxParam(idx), query);
  }

  @Get(":idx/boards")
  @ApiOperation({ summary: "회원이 작성한 게시글 목록 조회" })
  @Permissions("user:read")
  listBoards(@Param("idx") idx: string, @Query() query: AdminUserHistoryQueryDto) {
    return this.adminUsers.listBoards(parseUserIdxParam(idx), query);
  }

  @Get(":idx/audit-logs")
  @ApiOperation({ summary: "회원 대상 어드민 작업 이력 조회 (관리자 IP 제외)" })
  @Permissions("user:read")
  listAuditLogs(@Param("idx") idx: string, @Query() query: AdminUserHistoryQueryDto) {
    return this.adminUsers.listAuditLogs(parseUserIdxParam(idx), query);
  }

  @Post(":idx/suspend")
  @ApiOperation({ summary: "회원 정지 (본인 불가, 어드민 계정은 admin:manage 필요)" })
  @Permissions("user:suspend")
  suspend(
    @Param("idx") idx: string,
    @Body() dto: SuspendUserDto,
    @Req() req: Request & { user: AuthUser },
  ) {
    return this.adminUsers.suspendUser(parseUserIdxParam(idx), dto, req.user, req.ip);
  }

  @Post(":idx/unsuspend")
  @ApiOperation({ summary: "회원 정지 해제 (정지 상태가 아니면 409)" })
  @Permissions("user:suspend")
  unsuspend(
    @Param("idx") idx: string,
    @Req() req: Request & { user: AuthUser },
  ) {
    return this.adminUsers.unsuspendUser(parseUserIdxParam(idx), req.user, req.ip);
  }

  @Post(":idx/force-logout")
  @ApiOperation({ summary: "강제 로그아웃 (refreshToken 무효화, 어드민 계정은 admin:manage 필요)" })
  @Permissions("user:suspend")
  forceLogout(
    @Param("idx") idx: string,
    @Req() req: Request & { user: AuthUser },
  ) {
    return this.adminUsers.forceLogout(parseUserIdxParam(idx), req.user, req.ip);
  }

  @Post(":idx/points")
  @ApiOperation({ summary: "포인트 지급·차감" })
  @Permissions("point:adjust")
  adjustPoints(
    @Param("idx") idx: string,
    @Body() dto: AdjustPointDto,
    @Req() req: Request & { user: AuthUser },
  ) {
    return this.adminUsers.adjustPoints(parseUserIdxParam(idx), dto, req.user, req.ip);
  }

  @Patch(":idx/membership")
  @ApiOperation({ summary: "회원 멤버십 등급 직접 변경 (null 이면 해제)" })
  @Permissions("membership:manage")
  updateMembership(
    @Param("idx") idx: string,
    @Body() dto: UpdateMembershipDto,
    @Req() req: Request & { user: AuthUser },
  ) {
    return this.adminUsers.updateMembership(parseUserIdxParam(idx), dto, req.user, req.ip);
  }
}
