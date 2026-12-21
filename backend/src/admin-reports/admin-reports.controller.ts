import { Body, Controller, Get, HttpStatus, Param, Post, Query, Req } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Request } from "express";
import { Permissions } from "../auth/decorators/permissions.decorator";
import type { AuthUser } from "../auth/interfaces/auth-user.interface";
import { AppException } from "../common/errors/app.exception";
import { ErrorCode } from "../common/errors/error-code";
import { AdminReportsService } from "./admin-reports.service";
import {
  HideTargetReportsDto,
  RejectReportDto,
  ReportedPostDetailQueryDto,
  ReportedPostListQueryDto,
  ReportListQueryDto,
  ReportStatsQueryDto,
  ResolvePostReportsDto,
  ResolveReportDto,
} from "./dto/admin-reports.dto";

function parseTargetIdParam(value: string, label: string): bigint {
  if (!/^[1-9]\d{0,17}$/.test(value)) {
    throw new AppException(ErrorCode.VALIDATION_ERROR, `${label} 번호가 올바르지 않습니다.`, HttpStatus.BAD_REQUEST);
  }
  return BigInt(value);
}

@ApiBearerAuth()
@ApiTags("Admin - 신고 처리")
@Controller("admin/reports")
export class AdminReportsController {
  constructor(private readonly adminReports: AdminReportsService) {}

  @Get()
  @ApiOperation({ summary: "신고 목록" })
  @Permissions("report:read")
  listReports(@Query() query: ReportListQueryDto) {
    return this.adminReports.listReports(query);
  }

  // ── 게시글·댓글 단위 (":id" 보다 먼저 선언해야 경로가 가로채이지 않음) ──

  @Get("stats")
  @ApiOperation({ summary: "신고 현황 (기간별, kind=post|comment)" })
  @Permissions("report:read")
  getStats(@Query() query: ReportStatsQueryDto) {
    return this.adminReports.getTargetReportStats(query.kind ?? "post", query);
  }

  @Get("posts")
  @ApiOperation({ summary: "신고된 게시글 목록 (게시글 단위로 묶음)" })
  @Permissions("report:read")
  listReportedPosts(@Query() query: ReportedPostListQueryDto) {
    return this.adminReports.listReportedTargets("post", query);
  }

  @Get("posts/:boardId")
  @ApiOperation({ summary: "신고된 게시글 상세 + 신고 내역" })
  @Permissions("report:read")
  getReportedPost(@Param("boardId") boardId: string, @Query() query: ReportedPostDetailQueryDto) {
    return this.adminReports.getReportedTarget("post", parseTargetIdParam(boardId, "게시글"), query);
  }

  @Post("posts/:boardId/hide")
  @ApiOperation({ summary: "게시글 숨김 — 미처리 신고 일괄 처리 완료" })
  @Permissions("report:resolve")
  hidePost(
    @Param("boardId") boardId: string,
    @Body() dto: HideTargetReportsDto,
    @Req() req: Request & { user: AuthUser },
  ) {
    const id = parseTargetIdParam(boardId, "게시글");
    return this.adminReports.hideTargetReports("post", id, dto, req.user, req.ip);
  }

  @Post("posts/:boardId/reject")
  @ApiOperation({ summary: "게시글 신고 반려 — 미처리 신고 일괄 반려" })
  @Permissions("report:resolve")
  rejectPost(
    @Param("boardId") boardId: string,
    @Body() dto: ResolvePostReportsDto,
    @Req() req: Request & { user: AuthUser },
  ) {
    const id = parseTargetIdParam(boardId, "게시글");
    return this.adminReports.resolveTargetReports("post", id, "reject", dto.memo, req.user, req.ip);
  }

  @Post("posts/:boardId/unhide")
  @ApiOperation({ summary: "게시글 숨김 해제 — 마지막 숨김 처리를 반려로 번복" })
  @Permissions("report:resolve")
  unhidePost(
    @Param("boardId") boardId: string,
    @Body() dto: ResolvePostReportsDto,
    @Req() req: Request & { user: AuthUser },
  ) {
    const id = parseTargetIdParam(boardId, "게시글");
    return this.adminReports.revertTargetReports("post", id, "unhide", dto.memo, req.user, req.ip);
  }

  @Post("posts/:boardId/reopen")
  @ApiOperation({ summary: "게시글 다시 검토 — 마지막 처리 취소, 신고를 미처리로 되돌림" })
  @Permissions("report:resolve")
  reopenPost(
    @Param("boardId") boardId: string,
    @Body() dto: ResolvePostReportsDto,
    @Req() req: Request & { user: AuthUser },
  ) {
    const id = parseTargetIdParam(boardId, "게시글");
    return this.adminReports.revertTargetReports("post", id, "reopen", dto.memo, req.user, req.ip);
  }

  @Get("comments")
  @ApiOperation({ summary: "신고된 댓글 목록 (댓글 단위로 묶음)" })
  @Permissions("report:read")
  listReportedComments(@Query() query: ReportedPostListQueryDto) {
    return this.adminReports.listReportedTargets("comment", query);
  }

  @Get("comments/:commentId")
  @ApiOperation({ summary: "신고된 댓글 상세 + 신고 내역" })
  @Permissions("report:read")
  getReportedComment(@Param("commentId") commentId: string, @Query() query: ReportedPostDetailQueryDto) {
    return this.adminReports.getReportedTarget("comment", parseTargetIdParam(commentId, "댓글"), query);
  }

  @Post("comments/:commentId/hide")
  @ApiOperation({ summary: "댓글 숨김 — 미처리 신고 일괄 처리 완료" })
  @Permissions("report:resolve")
  hideComment(
    @Param("commentId") commentId: string,
    @Body() dto: HideTargetReportsDto,
    @Req() req: Request & { user: AuthUser },
  ) {
    const id = parseTargetIdParam(commentId, "댓글");
    return this.adminReports.hideTargetReports("comment", id, dto, req.user, req.ip);
  }

  @Post("comments/:commentId/reject")
  @ApiOperation({ summary: "댓글 신고 반려 — 미처리 신고 일괄 반려" })
  @Permissions("report:resolve")
  rejectComment(
    @Param("commentId") commentId: string,
    @Body() dto: ResolvePostReportsDto,
    @Req() req: Request & { user: AuthUser },
  ) {
    const id = parseTargetIdParam(commentId, "댓글");
    return this.adminReports.resolveTargetReports("comment", id, "reject", dto.memo, req.user, req.ip);
  }

  @Post("comments/:commentId/unhide")
  @ApiOperation({ summary: "댓글 숨김 해제 — 마지막 숨김 처리를 반려로 번복" })
  @Permissions("report:resolve")
  unhideComment(
    @Param("commentId") commentId: string,
    @Body() dto: ResolvePostReportsDto,
    @Req() req: Request & { user: AuthUser },
  ) {
    const id = parseTargetIdParam(commentId, "댓글");
    return this.adminReports.revertTargetReports("comment", id, "unhide", dto.memo, req.user, req.ip);
  }

  @Post("comments/:commentId/reopen")
  @ApiOperation({ summary: "댓글 다시 검토 — 마지막 처리 취소, 신고를 미처리로 되돌림" })
  @Permissions("report:resolve")
  reopenComment(
    @Param("commentId") commentId: string,
    @Body() dto: ResolvePostReportsDto,
    @Req() req: Request & { user: AuthUser },
  ) {
    const id = parseTargetIdParam(commentId, "댓글");
    return this.adminReports.revertTargetReports("comment", id, "reopen", dto.memo, req.user, req.ip);
  }

  // ── 신고 단건 ──

  @Get(":id")
  @ApiOperation({ summary: "신고 상세" })
  @Permissions("report:read")
  getReport(@Param("id") id: string) {
    return this.adminReports.getReport(BigInt(id));
  }

  @Post(":id/resolve")
  @ApiOperation({ summary: "신고 처리 완료 (action, memo)" })
  @Permissions("report:resolve")
  resolveReport(
    @Param("id") id: string,
    @Body() dto: ResolveReportDto,
    @Req() req: Request & { user: AuthUser },
  ) {
    return this.adminReports.resolveReport(BigInt(id), dto, req.user, req.ip);
  }

  @Post(":id/reject")
  @ApiOperation({ summary: "신고 거절" })
  @Permissions("report:resolve")
  rejectReport(
    @Param("id") id: string,
    @Body() dto: RejectReportDto,
    @Req() req: Request & { user: AuthUser },
  ) {
    return this.adminReports.rejectReport(BigInt(id), dto.memo, req.user, req.ip);
  }
}
