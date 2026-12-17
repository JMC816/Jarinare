import { HttpStatus, Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import type { Prisma } from "../generated/prisma/client";
import { AppException } from "../common/errors/app.exception";
import { ErrorCode } from "../common/errors/error-code";
import { AuditService } from "../audit/audit.service";
import { isSuspended } from "../auth/helpers/check-suspension";
import type { AuthUser } from "../auth/interfaces/auth-user.interface";
import type {
  CreateReportDto,
  ReportedPostDetailQueryDto,
  ReportedPostListQueryDto,
  ReportListQueryDto,
  ReportStatsQueryDto,
  ResolveReportDto,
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
  ) {}

  async createReport(dto: CreateReportDto, reporterIdx: bigint) {
    // 반려(REJECTED)된 신고만 있으면 재신고 허용 — 대기 중이거나 처리(숨김)된 신고가 있으면 차단
    const existing = await this.prisma.report.findFirst({
      where: {
        reporterIdx,
        targetType: dto.targetType,
        targetId: BigInt(dto.targetId),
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
        targetType: dto.targetType,
        targetId: BigInt(dto.targetId),
        reasonCode: dto.reasonCode,
        detail: dto.detail ?? null,
      },
    });

    return serializeReport(report as unknown as Record<string, unknown>);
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

  async resolveReport(id: bigint, dto: ResolveReportDto, actor: AuthUser, ip: string | undefined) {
    const report = await this.prisma.report.findUnique({ where: { id } });
    if (!report) throw new AppException(ErrorCode.NOT_FOUND, "신고를 찾을 수 없습니다.", HttpStatus.NOT_FOUND);
    if (report.status === "RESOLVED" || report.status === "REJECTED") {
      throw new AppException(ErrorCode.CONFLICT, "이미 처리된 신고입니다.", HttpStatus.CONFLICT);
    }

    const before = { status: report.status, action: report.action };

    const updated = await this.prisma.report.update({
      where: { id },
      data: {
        status: dto.status,
        action: dto.action ?? null,
        handlerIdx: BigInt(actor.idx),
        handlerMemo: dto.memo ?? null,
        handledAt: new Date(),
      },
    });

    // action이 hide면 대상 콘텐츠 숨김 처리
    if (dto.action === "hide") {
      await this.applyHide(report.targetType, report.targetId);
    }

    this.audit.log({
      actorIdx: actor.idx,
      action: "report.resolve",
      targetType: "report",
      targetId: id.toString(),
      before,
      after: { status: dto.status, action: dto.action, memo: dto.memo },
      ip,
    });

    return serializeReport(updated as unknown as Record<string, unknown>);
  }

  async rejectReport(id: bigint, memo: string | undefined, actor: AuthUser, ip: string | undefined) {
    return this.resolveReport(id, { status: "REJECTED", memo }, actor, ip);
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
      this.prisma.report.groupBy({ by: ["targetId"], where: { ...base, status: { in: PENDING_STATUSES } } }),
      query.reasonCode
        ? this.prisma.report.groupBy({ by: ["targetId"], where: { ...base, reasonCode: query.reasonCode } })
        : Promise.resolve(null),
    ]);

    const pendingIds = new Set(pendingGroups.map((g) => g.targetId.toString()));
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

    const [target, total, pendingCount, reasonGroups, reports] = await Promise.all([
      this.loadTargetDetail(kind, targetId),
      this.prisma.report.count({ where }),
      this.prisma.report.count({ where: { ...where, status: { in: PENDING_STATUSES } } }),
      this.prisma.report.groupBy({ by: ["reasonCode"], where, _count: { _all: true } }),
      this.prisma.report.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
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
    memo: string | undefined,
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
        data: { status, action, handlerIdx: BigInt(actor.idx), handlerMemo: memo ?? null, handledAt },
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

  private async applyHide(targetType: string, targetId: bigint) {
    if (POST_TARGET_TYPES.includes(targetType)) {
      await this.prisma.board.update({ where: { id: targetId }, data: { isHidden: true } }).catch(() => null);
    } else if (targetType === "comment") {
      await this.prisma.comment.update({ where: { id: targetId }, data: { isHidden: true } }).catch(() => null);
    }
  }
}
