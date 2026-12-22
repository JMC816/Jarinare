import { HttpStatus, Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { postHiddenException } from "../board/post-visibility";
import type { Prisma } from "../generated/prisma/client";
import { AppException } from "../common/errors/app.exception";
import { ErrorCode } from "../common/errors/error-code";
import { AuditService } from "../audit/audit.service";
import { isSuspended } from "../auth/helpers/check-suspension";
import type { AuthUser } from "../auth/interfaces/auth-user.interface";
import { AdminUsersService } from "../admin-users/admin-users.service";
import { RolePermissionsService } from "../role-permissions/role-permissions.service";
import type {
  CreateReportDto,
  HideTargetReportsDto,
  ReportedPostDetailQueryDto,
  ReportedPostListQueryDto,
  ReportListQueryDto,
  ReportStatsQueryDto,
} from "./dto/admin-reports.dto";

const PAGE_SIZE = 20;

/** 게시글(Board) 에 대한 신고 — 후기도 Board 테이블에 저장된다 */
const POST_TARGET_TYPES = ["board", "review"];

/** 신고 관리 화면의 대상 종류 — post: 게시글·후기, comment: 댓글 */
export type ReportTargetKind = "post" | "comment";
const TARGET_TYPES: Record<ReportTargetKind, string[]> = {
  post: POST_TARGET_TYPES,
  comment: ["comment"],
};
const PENDING_STATUSES = ["RECEIVED", "REVIEWING"];
const HANDLED_STATUSES = ["RESOLVED", "REJECTED"];
/** users.suspend_reason VARCHAR(255) — 작성자 정지 사유로 처리 메모를 쓴다 */
const MAX_SUSPEND_REASON_LENGTH = 255;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** KST 기준 기간 시작 시각 — 이번 주는 월요일 00:00 부터 */
export function periodStart(period: "today" | "week" | "month", now = new Date()): Date {
  const kst = new Date(now.getTime() + KST_OFFSET_MS);
  const y = kst.getUTCFullYear();
  const m = kst.getUTCMonth();
  const d = kst.getUTCDate();
  if (period === "month") return new Date(Date.UTC(y, m, 1) - KST_OFFSET_MS);
  const todayStart = Date.UTC(y, m, d) - KST_OFFSET_MS;
  if (period === "week") return new Date(todayStart - ((kst.getUTCDay() + 6) % 7) * DAY_MS);
  return new Date(todayStart);
}

function maskName(name: string | null | undefined): string {
  if (!name) return "-";
  if (name.length <= 1) return "*";
  if (name.length === 2) return `${name[0]}*`;
  return name[0] + "*".repeat(name.length - 2) + name[name.length - 1];
}

function serializeReport(r: Record<string, unknown>) {
  return {
    ...r,
    id: (r.id as bigint).toString(),
    reporterIdx: (r.reporterIdx as bigint).toString(),
    targetId: (r.targetId as bigint).toString(),
    handlerIdx: r.handlerIdx ? (r.handlerIdx as bigint).toString() : null,
  };
}

@Injectable()
export class AdminReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly adminUsers: AdminUsersService,
    private readonly rolePermissions: RolePermissionsService,
  ) {}

  async createReport(dto: CreateReportDto, reporterIdx: bigint) {
    const targetId = BigInt(dto.targetId);
    // board·review 는 화면이 보낸 값과 상관없이 실제 글 종류로 저장 (인기 게시글에서 연 후기는 board 로 옴)
    const targetType = await this.assertReportable(dto.targetType, targetId, reporterIdx);
    // 같은 글은 board·review 어느 쪽으로 신고했든 하나로 본다 — 어드민이 둘을 같은 게시글로 묶어 보는 것과 같은 기준
    const sameTargetTypes = POST_TARGET_TYPES.includes(targetType) ? POST_TARGET_TYPES : [targetType];

    // 반려(REJECTED)된 신고만 있으면 재신고 허용 — 대기 중이거나 처리(숨김)된 신고가 있으면 차단
    const existing = await this.prisma.report.findFirst({
      where: {
        reporterIdx,
        targetType: { in: sameTargetTypes },
        targetId,
        status: { not: "REJECTED" },
      },
      select: { status: true },
    });
    if (existing) {
      const message = PENDING_STATUSES.includes(existing.status)
        ? "이미 신고한 대상입니다. 처리 결과를 기다려 주세요."
        : "이미 처리된 신고 대상입니다.";
      throw new AppException(ErrorCode.CONFLICT, message, HttpStatus.CONFLICT);
    }

    const report = await this.prisma.report.create({
      data: {
        reporterIdx,
        targetType,
        targetId,
        reasonCode: dto.reasonCode,
        detail: dto.detail ?? null,
      },
    });

    return serializeReport(report as unknown as Record<string, unknown>);
  }

  /**
   * 신고 대상 확인 — 없는 대상이면 404, 숨긴 글(댓글이면 숨긴 글의 댓글)이면 404 POST_HIDDEN,
   * 본인 글·댓글·본인 계정이면 400, 숨긴 댓글이면 409.
   * board·review 는 글 종류와 상관없이 받고, 저장할 targetType 을 실제 글 종류(후기면 review)로 돌려준다.
   */
  private async assertReportable(targetType: string, targetId: bigint, reporterIdx: bigint): Promise<string> {
    let ownerIdx: bigint | null = null;
    let postHidden = false;
    let commentHidden = false;
    if (POST_TARGET_TYPES.includes(targetType)) {
      const board = await this.prisma.board.findUnique({
        where: { id: targetId },
        select: { type: true, authorIdx: true, isHidden: true },
      });
      if (board) {
        ownerIdx = board.authorIdx;
        postHidden = board.isHidden;
        targetType = board.type.toLowerCase() === "review" ? "review" : "board";
      }
    } else if (targetType === "comment") {
      const comment = await this.prisma.comment.findUnique({
        where: { id: targetId },
        select: { authorIdx: true, isHidden: true, board: { select: { isHidden: true } } },
      });
      ownerIdx = comment?.authorIdx ?? null;
      postHidden = comment?.board?.isHidden ?? false;
      commentHidden = comment?.isHidden ?? false;
    } else if (targetType === "user") {
      const user = await this.prisma.user.findUnique({ where: { idx: targetId }, select: { idx: true, status: true } });
      if (user && user.status !== "withdrawn") ownerIdx = user.idx;
    }

    if (ownerIdx === null) {
      throw new AppException(ErrorCode.REPORT_TARGET_NOT_FOUND, "신고할 대상을 찾을 수 없습니다.", HttpStatus.NOT_FOUND);
    }
    // 숨긴 글 — 열어 둔 화면에서 들어오는 신고. 화면은 POST_HIDDEN 을 보고 글에서 내보낸다
    if (postHidden) throw postHiddenException();
    if (ownerIdx === reporterIdx) {
      const message = targetType === "user" ? "자기 자신은 신고할 수 없습니다." : "본인이 쓴 글은 신고할 수 없습니다.";
      throw new AppException(ErrorCode.REPORT_SELF_NOT_ALLOWED, message, HttpStatus.BAD_REQUEST);
    }
    // 숨긴 댓글 — 글은 보이므로 내보내지 않고 안내만 (새 미처리 신고로 다시 올라오지 않게)
    if (commentHidden) {
      throw new AppException(ErrorCode.CONFLICT, "이미 처리된 대상입니다.", HttpStatus.CONFLICT);
    }
    return targetType;
  }

  async listReports(query: ReportListQueryDto) {
    const page = query.page ?? 1;
    const skip = (page - 1) * PAGE_SIZE;
    const where: Prisma.ReportWhereInput = query.status ? { status: query.status } : {};

    // 피신고 회원 필터 — 회원 본인 + 작성한 게시글·후기·댓글 대상 신고
    if (query.targetUserIdx) {
      where.OR = await this.reportsAgainstUserWhere(BigInt(query.targetUserIdx));
    }

    const [total, reports] = await this.prisma.$transaction([
      this.prisma.report.count({ where }),
      this.prisma.report.findMany({
        where,
        skip,
        take: PAGE_SIZE,
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return {
      data: reports.map((r) => serializeReport(r as unknown as Record<string, unknown>)),
      total,
      page,
      totalPages: Math.ceil(total / PAGE_SIZE),
    };
  }

  async getReport(id: bigint) {
    const report = await this.prisma.report.findUnique({ where: { id } });
    if (!report) throw new AppException(ErrorCode.NOT_FOUND, "신고를 찾을 수 없습니다.", HttpStatus.NOT_FOUND);
    return serializeReport(report as unknown as Record<string, unknown>);
  }

  // ── 대상(게시글·댓글) 단위 신고 관리 ──────────────────────────────────────

  /** 회원 본인 + 작성한 게시글·후기·댓글을 대상으로 한 신고 조건 */
  private async reportsAgainstUserWhere(userIdx: bigint): Promise<Prisma.ReportWhereInput[]> {
    const [boards, comments] = await Promise.all([
      this.prisma.board.findMany({ where: { authorIdx: userIdx }, select: { id: true } }),
      this.prisma.comment.findMany({ where: { authorIdx: userIdx }, select: { id: true } }),
    ]);
    const boardIds = boards.map((b) => b.id);
    const commentIds = comments.map((c) => c.id);
    return [
      { targetType: "user", targetId: userIdx },
      ...(boardIds.length ? [{ targetType: { in: POST_TARGET_TYPES }, targetId: { in: boardIds } }] : []),
      ...(commentIds.length ? [{ targetType: "comment", targetId: { in: commentIds } }] : []),
    ];
  }

  /** 신고 현황 — 미처리 대상 수는 기간과 무관, 나머지는 기간 내 집계 */
  async getTargetReportStats(kind: ReportTargetKind, query: ReportStatsQueryDto, now = new Date()) {
    const start = periodStart(query.period ?? "today", now);
    const kindWhere: Prisma.ReportWhereInput = { targetType: { in: TARGET_TYPES[kind] } };

    const [pendingGroups, receivedCount, receivedGroups, reasonGroups, handledReports] = await Promise.all([
      this.prisma.report.groupBy({
        by: ["targetId"],
        where: { ...kindWhere, status: { in: PENDING_STATUSES } },
      }),
      this.prisma.report.count({ where: { ...kindWhere, createdAt: { gte: start } } }),
      this.prisma.report.groupBy({ by: ["targetId"], where: { ...kindWhere, createdAt: { gte: start } } }),
      this.prisma.report.groupBy({
        by: ["reasonCode"],
        where: { ...kindWhere, createdAt: { gte: start } },
        _count: { _all: true },
      }),
      this.prisma.report.findMany({
        where: { ...kindWhere, handledAt: { gte: start } },
        select: { targetId: true, status: true, action: true, handledAt: true },
      }),
    ]);

    // 처리 단위 = 대상 + 처리 시각 (한 번의 처리로 여러 신고가 함께 닫힌다)
    const handled = new Map<string, { hidden: boolean; rejected: boolean }>();
    for (const r of handledReports) {
      const key = `${r.targetId}:${r.handledAt!.getTime()}`;
      if (!handled.has(key)) {
        handled.set(key, { hidden: r.action === "hide", rejected: r.status === "REJECTED" });
      }
    }
    const handledList = [...handled.values()];

    // 하루 평균 처리 수 — 기간 시작부터 오늘까지 지난 일수(오늘 포함)로 나눔, 소수 첫째 자리
    const elapsedDays = Math.max(1, Math.ceil((now.getTime() - start.getTime()) / DAY_MS));
    const avgHandledPerDay = Math.round((handledList.length / elapsedDays) * 10) / 10;

    return {
      kind,
      period: query.period ?? "today",
      from: start.toISOString(),
      pendingTargets: pendingGroups.length,
      receivedReports: receivedCount,
      receivedTargets: receivedGroups.length,
      handledTargets: handledList.length,
      hiddenTargets: handledList.filter((h) => h.hidden).length,
      rejectedTargets: handledList.filter((h) => h.rejected).length,
      elapsedDays,
      avgHandledPerDay,
      reasons: reasonGroups.map((g) => ({ code: g.reasonCode, count: g._count._all })),
    };
  }

  /** 검색어에 맞는 대상 id — 게시글은 제목, 댓글은 내용 / 숫자면 작성자 idx 도 */
  private async searchTargetIds(kind: ReportTargetKind, q: string): Promise<bigint[]> {
    const byAuthor = /^\d{1,18}$/.test(q) ? [{ authorIdx: BigInt(q) }] : [];
    if (kind === "post") {
      const boards = await this.prisma.board.findMany({
        where: { OR: [{ title: { contains: q } }, ...byAuthor] },
        select: { id: true },
      });
      return boards.map((b) => b.id);
    }
    const comments = await this.prisma.comment.findMany({
      where: { OR: [{ content: { contains: q } }, ...byAuthor] },
      select: { id: true },
    });
    return comments.map((c) => c.id);
  }

  /** 대상 기본 정보 (목록용) — 삭제된 대상은 결과에 없음 */
  private async loadTargetSummaries(kind: ReportTargetKind, ids: bigint[]) {
    const map = new Map<
      string,
      { title: string; boardId: string; boardTitle: string | null; boardType: string | null; isHidden: boolean }
    >();
    if (kind === "post") {
      const boards = await this.prisma.board.findMany({
        where: { id: { in: ids } },
        select: { id: true, title: true, type: true, isHidden: true },
      });
      for (const b of boards) {
        map.set(b.id.toString(), {
          title: b.title,
          boardId: b.id.toString(),
          boardTitle: b.title,
          boardType: b.type,
          isHidden: b.isHidden,
        });
      }
    } else {
      const comments = await this.prisma.comment.findMany({
        where: { id: { in: ids } },
        select: { id: true, content: true, isHidden: true, board: { select: { id: true, title: true, type: true } } },
      });
      for (const c of comments) {
        map.set(c.id.toString(), {
          title: c.content,
          boardId: c.board.id.toString(),
          boardTitle: c.board.title,
          boardType: c.board.type,
          isHidden: c.isHidden,
        });
      }
    }
    return map;
  }

  /** 신고된 게시글·댓글 목록 — 대상 단위로 묶음 */
  async listReportedTargets(kind: ReportTargetKind, query: ReportedPostListQueryDto) {
    const status = query.status ?? "pending";
    const sort = query.sort ?? "report";
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const base: Prisma.ReportWhereInput = { targetType: { in: TARGET_TYPES[kind] } };

    const q = query.q?.trim();
    if (q) {
      const ids = await this.searchTargetIds(kind, q);
      if (!ids.length) return { data: [], total: 0, page, totalPages: 0 };
      base.targetId = { in: ids };
    }

    const [groups, pendingGroups, reasonMatched] = await Promise.all([
      this.prisma.report.groupBy({
        by: ["targetId"],
        where: base,
        _count: { _all: true },
        _max: { createdAt: true },
      }),
      this.prisma.report.groupBy({
        by: ["targetId"],
        where: { ...base, status: { in: PENDING_STATUSES } },
        _min: { createdAt: true },
      }),
      query.reasonCode
        ? this.prisma.report.groupBy({ by: ["targetId"], where: { ...base, reasonCode: query.reasonCode } })
        : Promise.resolve(null),
    ]);

    const pendingIds = new Set(pendingGroups.map((g) => g.targetId.toString()));
    // 대상별 가장 오래된 미처리 신고 시각 — 오래 기다린 순 정렬 기준
    const oldestPending = new Map(
      pendingGroups.map((g) => [g.targetId.toString(), g._min?.createdAt?.getTime() ?? 0]),
    );
    const reasonIds = reasonMatched ? new Set(reasonMatched.map((g) => g.targetId.toString())) : null;

    const filtered = groups
      .filter((g) => {
        const id = g.targetId.toString();
        if (reasonIds && !reasonIds.has(id)) return false;
        if (status === "pending") return pendingIds.has(id);
        if (status === "resolved") return !pendingIds.has(id);
        return true;
      })
      .sort((a, b) => {
        const latestDiff = (b._max.createdAt?.getTime() ?? 0) - (a._max.createdAt?.getTime() ?? 0);
        if (sort === "latest") return latestDiff;
        if (sort === "waiting") {
          // 미처리 대상이 먼저, 그 안에서는 오래 기다린 순. 미처리 없는 대상은 최신 신고 순
          const aWait = oldestPending.get(a.targetId.toString());
          const bWait = oldestPending.get(b.targetId.toString());
          if (aWait !== undefined && bWait !== undefined) return aWait - bWait || latestDiff;
          if (aWait !== undefined) return -1;
          if (bWait !== undefined) return 1;
          return latestDiff;
        }
        return b._count._all - a._count._all || latestDiff;
      });

    const total = filtered.length;
    const pageGroups = filtered.slice((page - 1) * limit, page * limit);
    const pageIds = pageGroups.map((g) => g.targetId);

    const [targets, reasonGroups] = pageIds.length
      ? await Promise.all([
          this.loadTargetSummaries(kind, pageIds),
          this.prisma.report.groupBy({
            by: ["targetId", "reasonCode"],
            where: { ...base, targetId: { in: pageIds } },
            _count: { _all: true },
          }),
        ])
      : [new Map<string, never>(), []];

    return {
      data: pageGroups.map((g) => {
        const id = g.targetId.toString();
        const target = targets.get(id);
        const reasons = reasonGroups
          .filter((r) => r.targetId.toString() === id)
          .map((r) => ({ code: r.reasonCode, count: r._count._all }))
          .sort((a, b) => b.count - a.count);
        return {
          targetId: id,
          kind,
          title: target?.title ?? null,
          boardId: target?.boardId ?? null,
          boardTitle: target?.boardTitle ?? null,
          boardType: target?.boardType ?? null,
          isDeleted: !target,
          status: pendingIds.has(id) ? "pending" : target?.isHidden ? "hidden" : "resolved",
          reportCount: g._count._all,
          latestReportAt: g._max.createdAt,
          reasons,
        };
      }),
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  /** 대상 상세 정보 — 없으면 null (삭제됨) */
  private async loadTargetDetail(kind: ReportTargetKind, id: bigint) {
    if (kind === "post") {
      const board = await this.prisma.board.findUnique({
        where: { id },
        select: {
          id: true,
          title: true,
          type: true,
          content: true,
          imageUrl: true,
          viewCount: true,
          isHidden: true,
          createdAt: true,
          authorIdx: true,
          author: { select: { name: true, suspendedUntil: true, suspendReason: true } },
          _count: { select: { comments: true } },
        },
      });
      if (!board) return null;
      return {
        authorIdx: board.authorIdx,
        authorName: board.author?.name,
        authorUser: board.author,
        isHidden: board.isHidden,
        post: {
          title: board.title,
          boardType: board.type,
          content: board.content,
          imageUrl: board.imageUrl,
          viewCount: board.viewCount,
          commentCount: board._count.comments,
          isHidden: board.isHidden,
          createdAt: board.createdAt,
        },
        comment: null,
      };
    }
    const comment = await this.prisma.comment.findUnique({
      where: { id },
      select: {
        content: true,
        isHidden: true,
        liked: true,
        parentId: true,
        createdAt: true,
        authorIdx: true,
        author: { select: { name: true, suspendedUntil: true, suspendReason: true } },
        board: { select: { id: true, title: true, type: true, isHidden: true } },
      },
    });
    if (!comment) return null;
    return {
      authorIdx: comment.authorIdx,
      authorName: comment.author?.name,
      authorUser: comment.author,
      isHidden: comment.isHidden,
      post: null,
      comment: {
        content: comment.content,
        isReply: comment.parentId !== null,
        likeCount: Number(comment.liked),
        isHidden: comment.isHidden,
        createdAt: comment.createdAt,
        board: {
          id: comment.board.id.toString(),
          title: comment.board.title,
          type: comment.board.type,
          isHidden: comment.board.isHidden,
        },
      },
    };
  }

  /** 신고된 게시글·댓글 상세 — 대상·작성자 정보 + 신고 내역 */
  async getReportedTarget(kind: ReportTargetKind, targetId: bigint, query: ReportedPostDetailQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 5;
    const where: Prisma.ReportWhereInput = { targetType: { in: TARGET_TYPES[kind] }, targetId };

    const [target, total, pendingCount, hideBatchCount, reasonGroups, reports, lastHandling] = await Promise.all([
      this.loadTargetDetail(kind, targetId),
      this.prisma.report.count({ where }),
      this.prisma.report.count({ where: { ...where, status: { in: PENDING_STATUSES } } }),
      // 신고 처리로 숨긴 기록 — 숨김 해제(unhide)가 되돌릴 대상
      this.prisma.report.count({ where: { ...where, status: "RESOLVED", action: "hide", handledAt: { not: null } } }),
      this.prisma.report.groupBy({ by: ["reasonCode"], where, _count: { _all: true } }),
      this.prisma.report.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.loadLastHandling(kind, targetId),
    ]);

    if (!total) {
      const label = kind === "post" ? "게시글" : "댓글";
      throw new AppException(ErrorCode.NOT_FOUND, `신고된 ${label}을 찾을 수 없습니다.`, HttpStatus.NOT_FOUND);
    }

    const reporters = await this.prisma.user.findMany({
      where: { idx: { in: [...new Set(reports.map((r) => r.reporterIdx))] } },
      select: { idx: true, name: true },
    });
    const reporterName = new Map(reporters.map((u) => [u.idx.toString(), u.name]));

    let author: {
      idx: string;
      name: string;
      reportCount: number;
      suspendCount: number;
      // 현재 정지 중이면 종료일시·사유, 아니면 null
      suspension: { until: Date; reason: string | null } | null;
    } | null = null;
    if (target) {
      const [authorReportCount, suspendCount] = await Promise.all([
        this.reportsAgainstUserWhere(target.authorIdx).then((or) => this.prisma.report.count({ where: { OR: or } })),
        this.prisma.adminAuditLog.count({
          where: { action: "user.suspend", targetType: "user", targetId: target.authorIdx.toString() },
        }),
      ]);
      author = {
        idx: target.authorIdx.toString(),
        name: target.authorName || "-",
        reportCount: authorReportCount,
        suspendCount,
        suspension:
          target.authorUser && isSuspended(target.authorUser)
            ? { until: target.authorUser.suspendedUntil as Date, reason: target.authorUser.suspendReason }
            : null,
      };
    }

    return {
      targetId: targetId.toString(),
      kind,
      isDeleted: !target,
      post: target?.post ?? null,
      comment: target?.comment ?? null,
      author,
      status: pendingCount ? "pending" : target?.isHidden ? "hidden" : "resolved",
      reportCount: total,
      pendingCount,
      lastHandling,
      // 숨김 해제 가능 — revertTargetReports("unhide") 와 같은 조건 (게시판 관리로만 숨긴 대상은 false)
      canUnhide: !!target?.isHidden && pendingCount === 0 && hideBatchCount > 0,
      reasons: reasonGroups
        .map((g) => ({ code: g.reasonCode, count: g._count._all }))
        .sort((a, b) => b.count - a.count),
      reports: {
        data: reports.map((r) => ({
          id: r.id.toString(),
          reporterIdx: r.reporterIdx.toString(),
          reporterName: maskName(reporterName.get(r.reporterIdx.toString())),
          reasonCode: r.reasonCode,
          detail: r.detail,
          status: r.status,
          action: r.action,
          createdAt: r.createdAt,
          handledAt: r.handledAt,
        })),
        total,
        page,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /** 대상에 들어온 미처리 신고를 한 번에 처리 — hide: 대상 숨김, reject: 반려 */
  async resolveTargetReports(
    kind: ReportTargetKind,
    targetId: bigint,
    decision: "hide" | "reject",
    memo: string,
    actor: AuthUser,
    ip: string | undefined,
  ) {
    const where: Prisma.ReportWhereInput = {
      targetType: { in: TARGET_TYPES[kind] },
      targetId,
      status: { in: PENDING_STATUSES },
    };
    const pending = await this.prisma.report.findMany({ where, select: { id: true } });
    if (!pending.length) {
      throw new AppException(ErrorCode.CONFLICT, "처리할 신고가 없습니다.", HttpStatus.CONFLICT);
    }

    const status = decision === "hide" ? "RESOLVED" : "REJECTED";
    const action = decision === "hide" ? "hide" : null;
    const handledAt = new Date();

    // 조회 이후 다른 관리자가 먼저 처리한 신고는 덮어쓰지 않도록 상태 조건을 다시 건다
    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.report.updateMany({
        where: { id: { in: pending.map((r) => r.id) }, status: { in: PENDING_STATUSES } },
        data: { status, action, handlerIdx: BigInt(actor.idx), handlerMemo: memo, handledAt },
      });
      if (!result.count) {
        throw new AppException(ErrorCode.CONFLICT, "이미 처리된 신고입니다.", HttpStatus.CONFLICT);
      }
      if (decision === "hide") {
        if (kind === "post") {
          await tx.board.updateMany({ where: { id: targetId }, data: { isHidden: true } });
        } else {
          await tx.comment.updateMany({ where: { id: targetId }, data: { isHidden: true } });
        }
      }
      return result;
    });

    this.audit.log({
      actorIdx: actor.idx,
      action: `report.${decision}_${kind}`,
      targetType: kind === "post" ? "board" : "comment",
      targetId: targetId.toString(),
      before: { pendingReportIds: pending.map((r) => r.id.toString()) },
      after: { status, action, memo },
      ip,
    });

    return { targetId: targetId.toString(), kind, status, action, handledCount: updated.count };
  }

  /**
   * 숨김 처리 — suspendUntil 이 있으면 작성자도 정지한다.
   * 정지는 회원 관리의 suspendUser 를 그대로 호출한다 (자기 자신·어드민 계정·종료일시 검사 포함).
   * 정지가 실패하면 숨김도 하지 않도록 정지를 먼저 한다.
   */
  async hideTargetReports(
    kind: ReportTargetKind,
    targetId: bigint,
    dto: HideTargetReportsDto,
    actor: AuthUser,
    ip: string | undefined,
  ) {
    let suspendedAuthorIdx: string | null = null;
    if (dto.suspendUntil) {
      const pendingCount = await this.prisma.report.count({
        where: { targetType: { in: TARGET_TYPES[kind] }, targetId, status: { in: PENDING_STATUSES } },
      });
      if (!pendingCount) {
        throw new AppException(ErrorCode.CONFLICT, "처리할 신고가 없습니다.", HttpStatus.CONFLICT);
      }
      // 회원 정지 API 의 @Permissions("user:suspend") 와 같은 기준
      const canSuspend = await this.rolePermissions.hasPermission(actor.adminRoleCode ?? actor.role, "user:suspend");
      if (!canSuspend) {
        throw new AppException(ErrorCode.FORBIDDEN, "회원 정지 권한이 없습니다.", HttpStatus.FORBIDDEN);
      }
      if (dto.memo.length > MAX_SUSPEND_REASON_LENGTH) {
        throw new AppException(
          ErrorCode.VALIDATION_ERROR,
          `작성자도 정지할 때는 처리 메모를 ${MAX_SUSPEND_REASON_LENGTH}자 이내로 입력해 주세요.`,
          HttpStatus.BAD_REQUEST,
        );
      }
      const authorIdx = await this.findAuthorIdx(kind, targetId);
      if (authorIdx === null) {
        throw new AppException(ErrorCode.NOT_FOUND, "작성자를 찾을 수 없습니다.", HttpStatus.NOT_FOUND);
      }
      await this.adminUsers.suspendUser(authorIdx, { until: dto.suspendUntil, reason: dto.memo }, actor, ip);
      suspendedAuthorIdx = authorIdx.toString();
    }

    const result = await this.resolveTargetReports(kind, targetId, "hide", dto.memo, actor, ip);
    return { ...result, suspendedAuthorIdx };
  }

  /**
   * 마지막 처리 되돌리기
   *  - unhide: 신고로 숨긴 대상을 다시 노출하고, 그 신고들을 반려로 바꾼다 (판단 번복)
   *  - reopen: 마지막 처리를 취소해 신고를 미처리로 되돌린다. 숨겼던 대상은 다시 노출한다
   */
  async revertTargetReports(
    kind: ReportTargetKind,
    targetId: bigint,
    mode: "unhide" | "reopen",
    memo: string,
    actor: AuthUser,
    ip: string | undefined,
  ) {
    const kindWhere: Prisma.ReportWhereInput = { targetType: { in: TARGET_TYPES[kind] }, targetId };
    const [pendingCount, last, target] = await Promise.all([
      this.prisma.report.count({ where: { ...kindWhere, status: { in: PENDING_STATUSES } } }),
      // unhide 는 마지막 "숨김" 처리, reopen 은 마지막 처리(숨김·반려 무관)를 되돌린다
      this.prisma.report.findFirst({
        where:
          mode === "unhide"
            ? { ...kindWhere, status: "RESOLVED", action: "hide", handledAt: { not: null } }
            : { ...kindWhere, status: { in: HANDLED_STATUSES }, handledAt: { not: null } },
        orderBy: { handledAt: "desc" },
      }),
      this.loadHiddenState(kind, targetId),
    ]);
    if (pendingCount) {
      throw new AppException(ErrorCode.CONFLICT, "미처리 신고가 있습니다. 먼저 처리해 주세요.", HttpStatus.CONFLICT);
    }
    if (mode === "unhide" && !target?.isHidden) {
      throw new AppException(ErrorCode.CONFLICT, "숨김 상태가 아닙니다.", HttpStatus.CONFLICT);
    }
    if (!last) {
      const message = mode === "unhide" ? "신고 처리로 숨긴 대상이 아닙니다." : "되돌릴 처리 내역이 없습니다.";
      throw new AppException(ErrorCode.CONFLICT, message, HttpStatus.CONFLICT);
    }
    // 숨김 처리를 되돌리는 경우만 대상을 다시 노출한다
    const wasHidden = last.action === "hide";

    // 한 번의 처리로 함께 닫힌 신고 묶음 — 같은 처리 시각·상태·조치
    const batchWhere: Prisma.ReportWhereInput = {
      ...kindWhere,
      status: last.status,
      action: last.action,
      handledAt: last.handledAt,
    };
    const handledAt = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.report.updateMany({
        where: batchWhere,
        data:
          mode === "unhide"
            ? { status: "REJECTED", action: null, handlerIdx: BigInt(actor.idx), handlerMemo: memo, handledAt }
            : { status: "RECEIVED", action: null, handlerIdx: null, handlerMemo: null, handledAt: null },
      });
      if (!updated.count) {
        throw new AppException(ErrorCode.CONFLICT, "이미 변경된 처리입니다. 새로고침해 주세요.", HttpStatus.CONFLICT);
      }
      if (wasHidden) {
        if (kind === "post") {
          await tx.board.updateMany({ where: { id: targetId }, data: { isHidden: false } });
        } else {
          await tx.comment.updateMany({ where: { id: targetId }, data: { isHidden: false } });
        }
      }
      return updated;
    });

    this.audit.log({
      actorIdx: actor.idx,
      action: `report.${mode}_${kind}`,
      targetType: kind === "post" ? "board" : "comment",
      targetId: targetId.toString(),
      before: {
        status: last.status,
        action: last.action,
        memo: last.handlerMemo,
        handlerIdx: last.handlerIdx?.toString() ?? null,
        handledAt: last.handledAt,
        isHidden: wasHidden,
      },
      after:
        mode === "unhide"
          ? { status: "REJECTED", action: null, memo, isHidden: false }
          : { status: "RECEIVED", isHidden: false },
      reason: memo,
      ip,
    });

    return { targetId: targetId.toString(), kind, mode, revertedCount: result.count };
  }

  /** 마지막 처리 정보 — 처리 메모·처리한 관리자·처리 일시 */
  private async loadLastHandling(kind: ReportTargetKind, targetId: bigint) {
    const kindWhere: Prisma.ReportWhereInput = { targetType: { in: TARGET_TYPES[kind] }, targetId };
    const last = await this.prisma.report.findFirst({
      where: { ...kindWhere, status: { in: HANDLED_STATUSES }, handledAt: { not: null } },
      orderBy: { handledAt: "desc" },
    });
    if (!last) return null;
    const [count, handler] = await Promise.all([
      this.prisma.report.count({
        where: { ...kindWhere, status: last.status, action: last.action, handledAt: last.handledAt },
      }),
      last.handlerIdx
        ? this.prisma.user.findUnique({ where: { idx: last.handlerIdx }, select: { name: true } })
        : Promise.resolve(null),
    ]);
    return {
      status: last.status,
      action: last.action,
      memo: last.handlerMemo,
      handlerIdx: last.handlerIdx?.toString() ?? null,
      handlerName: handler?.name ?? null,
      handledAt: last.handledAt,
      count,
    };
  }

  /** 대상 숨김 여부 — 삭제됐으면 null */
  private async loadHiddenState(kind: ReportTargetKind, targetId: bigint) {
    if (kind === "post") {
      return this.prisma.board.findUnique({ where: { id: targetId }, select: { isHidden: true } });
    }
    return this.prisma.comment.findUnique({ where: { id: targetId }, select: { isHidden: true } });
  }

  private async findAuthorIdx(kind: ReportTargetKind, targetId: bigint): Promise<bigint | null> {
    if (kind === "post") {
      const board = await this.prisma.board.findUnique({ where: { id: targetId }, select: { authorIdx: true } });
      return board?.authorIdx ?? null;
    }
    const comment = await this.prisma.comment.findUnique({ where: { id: targetId }, select: { authorIdx: true } });
    return comment?.authorIdx ?? null;
  }
}
