import { HttpStatus, Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { PrismaService } from "../prisma/prisma.service";
import { AppException } from "../common/errors/app.exception";
import { ErrorCode } from "../common/errors/error-code";
import { AuditService } from "../audit/audit.service";
import { RolePermissionsService } from "../role-permissions/role-permissions.service";
import { releaseExpiredSuspension } from "../auth/helpers/check-suspension";
import type { AuthUser } from "../auth/interfaces/auth-user.interface";
import type {
  AdminUserListQueryDto,
  AdminUserHistoryQueryDto,
  AdjustPointDto,
  SuspendUserDto,
  UpdateMembershipDto,
} from "./dto/admin-users.dto";

const PAGE_SIZE = 20;
const AUDIT_PAGE_SIZE = 10;
// 포인트 잔액 컬럼(INT) 최댓값
const MAX_POINT_BALANCE = 2_147_483_647;
// 원문 조회 가능한 항목 — 한 번에 하나씩만 조회
const VIEW_FULL_FIELDS = ["name", "email"] as const;
type ViewFullField = (typeof VIEW_FULL_FIELDS)[number];
// idx 컬럼(signed BIGINT) 최댓값 — 넘는 값으로 조회하면 오류가 나므로 검색에서 제외
const MAX_USER_IDX = 9223372036854775807n;
const SUSPEND_EXPIRE_JOB = "user-suspend-expire";

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  const visible = local.length > 2 ? local.slice(0, 2) : local.slice(0, 1);
  return `${visible}${"*".repeat(local.length - visible.length)}@${domain}`;
}

function maskName(name: string): string {
  if (name.length <= 1) return "*";
  return name[0] + "*".repeat(name.length - 1);
}

/** 검색어를 회원 idx 로 변환 (숫자가 아니거나 범위를 넘으면 null) */
function parseUserIdx(q: string): bigint | null {
  if (!/^\d+$/.test(q)) return null;
  const idx = BigInt(q);
  return idx <= MAX_USER_IDX ? idx : null;
}

function isViewFullField(field: unknown): field is ViewFullField {
  return VIEW_FULL_FIELDS.includes(field as ViewFullField);
}

/** 이름·이메일은 마스킹하고, fullField 로 지정한 항목만 원문으로 반환 */
function serializeUser(u: Record<string, unknown>, fullField?: ViewFullField) {
  const email = u.email as string;
  const name = u.name as string;
  return {
    idx: (u.idx as bigint).toString(),
    email: fullField === "email" ? email : maskEmail(email),
    name: fullField === "name" ? name : maskName(name),
    status: u.status,
    provider: u.provider ?? null,
    suspendedUntil: u.suspendedUntil,
    suspendReason: u.suspendReason,
    membershipTierId: u.membershipTierId ? String(u.membershipTierId as bigint) : null,
    createdAt: u.createdAt,
  };
}

@Injectable()
export class AdminUsersService {
  private readonly logger = new Logger(AdminUsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly rolePermissions: RolePermissionsService,
  ) {}

  /** 어드민 계정은 admin:manage 권한이 있어야 처리할 수 있다 (권한 기준은 PermissionsGuard 와 동일) */
  private async assertCanManageTarget(
    target: { adminRoleId: bigint | null },
    actor: AuthUser,
  ): Promise<void> {
    if (target.adminRoleId === null) return;
    const allowed = await this.rolePermissions.hasPermission(
      actor.adminRoleCode ?? actor.role,
      "admin:manage",
    );
    if (!allowed) {
      throw new AppException(
        ErrorCode.FORBIDDEN,
        "어드민 계정은 어드민 관리 권한이 있어야 처리할 수 있습니다.",
        HttpStatus.FORBIDDEN,
      );
    }
  }

  /** 정지 종료일시가 지난 회원을 해제하고 해제 건수를 반환 (무기한 정지는 대상 아님) */
  async releaseExpiredSuspensions(): Promise<number> {
    const expired = await this.prisma.user.findMany({
      where: { status: "suspended", suspendedUntil: { lte: new Date() } },
      select: { idx: true, status: true, suspendedUntil: true, suspendReason: true },
    });
    let released = 0;
    for (const u of expired) {
      if (await releaseExpiredSuspension(u, this.prisma, this.audit)) released++;
    }
    return released;
  }

  @Cron(CronExpression.EVERY_MINUTE)
  private async runSuspendExpireCron(): Promise<void> {
    try {
      await this.releaseExpiredSuspensions();
    } catch (e) {
      const ymd = new Date()
        .toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" })
        .replace(/-/g, "");
      this.logger.warn(`정지 만료 해제 실패: ${String(e)}`);
      await this.prisma.schedulerRunLog
        .create({
          data: {
            jobName: SUSPEND_EXPIRE_JOB,
            status: "FAILED",
            startYmd: ymd,
            endYmd: ymd,
            startedAt: new Date(),
            endedAt: new Date(),
            errorMessage: e instanceof Error ? e.message : String(e),
          },
        })
        .catch((err) => this.logger.warn(`${SUSPEND_EXPIRE_JOB} 실패 로그 기록 실패: ${String(err)}`));
      return;
    }
    // 잡 성공 시 lastSuccessAt 갱신 (로그 행 미생성)
    await this.prisma.schedulerJobSetting
      .upsert({
        where: { name: SUSPEND_EXPIRE_JOB },
        update: { lastSuccessAt: new Date() },
        create: { name: SUSPEND_EXPIRE_JOB, lastSuccessAt: new Date() },
      })
      .catch((e) => this.logger.warn(`${SUSPEND_EXPIRE_JOB} lastSuccessAt 갱신 실패: ${String(e)}`));
  }

  async listUsers(query: AdminUserListQueryDto) {
    const page = query.page ?? 1;
    const skip = (page - 1) * PAGE_SIZE;

    const where: Record<string, unknown> = {};
    if (query.status) where.status = query.status;
    if (query.provider) where.provider = query.provider;
    const q = query.q?.trim();
    if (q) {
      const field = query.field ?? "all";
      const idx = parseUserIdx(q);
      // field=idx 인데 회원 번호로 쓸 수 없는 검색어면 빈 OR → 결과 0건
      where.OR = [
        ...(field === "all" || field === "email" ? [{ email: { contains: q } }] : []),
        ...(field === "all" || field === "name" ? [{ name: { contains: q } }] : []),
        ...((field === "all" || field === "idx") && idx !== null ? [{ idx }] : []),
      ];
    }
    const sortDir = query.sort === "createdAt_asc" ? "asc" : "desc";

    const [total, users] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        skip,
        take: PAGE_SIZE,
        // 가입일이 같으면 idx 로 정렬해 페이지 간 중복·누락 방지
        orderBy: [{ createdAt: sortDir }, { idx: sortDir }],
        select: {
          idx: true,
          email: true,
          name: true,
          status: true,
          suspendedUntil: true,
          suspendReason: true,
          membershipTierId: true,
          provider: true,
          createdAt: true,
        },
      }),
    ]);

    return {
      data: users.map((u) => serializeUser(u as unknown as Record<string, unknown>)),
      total,
      page,
      totalPages: Math.ceil(total / PAGE_SIZE),
    };
  }

  async getUser(
    targetIdx: bigint,
    actor: AuthUser,
    ip: string | undefined,
    viewFull: boolean,
    field?: string,
  ) {
    // 원문 조회는 항목 지정 필수 — 응답한 원문과 감사 로그 항목을 일치시킴
    let fullField: ViewFullField | undefined;
    if (viewFull) {
      if (!isViewFullField(field)) {
        throw new AppException(
          ErrorCode.VALIDATION_ERROR,
          "원문을 조회할 항목(name 또는 email)을 하나만 지정해야 합니다.",
          HttpStatus.BAD_REQUEST,
        );
      }
      fullField = field;
    }

    const user = await this.prisma.user.findUnique({
      where: { idx: targetIdx },
      select: {
        idx: true,
        email: true,
        name: true,
        status: true,
        suspendedUntil: true,
        suspendReason: true,
        membershipTierId: true,
        provider: true,
        createdAt: true,
        point: true,
      },
    });
    if (!user) throw new AppException(ErrorCode.USER_NOT_FOUND, "사용자를 찾을 수 없습니다.", HttpStatus.NOT_FOUND);

    if (fullField) {
      this.audit.log({
        actorIdx: actor.idx,
        action: "user.view_full",
        targetType: "user",
        targetId: targetIdx.toString(),
        after: { field: fullField },
        ip,
      });
    }

    return { ...serializeUser(user as unknown as Record<string, unknown>, fullField), point: user.point };
  }

  async listPointHistories(targetIdx: bigint, query: AdminUserHistoryQueryDto) {
    const user = await this.prisma.user.findUnique({ where: { idx: targetIdx }, select: { idx: true } });
    if (!user) throw new AppException(ErrorCode.USER_NOT_FOUND, "사용자를 찾을 수 없습니다.", HttpStatus.NOT_FOUND);

    const page = query.page ?? 1;
    const where = { userIdx: targetIdx };

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.pointHistory.count({ where }),
      this.prisma.pointHistory.findMany({
        where,
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        orderBy: { createdAt: "desc" },
        select: { id: true, amount: true, reason: true, memo: true, createdAt: true },
      }),
    ]);

    return {
      data: rows.map((r) => ({ ...r, id: r.id.toString() })),
      total,
      page,
      totalPages: Math.ceil(total / PAGE_SIZE),
    };
  }

  /** 해당 회원이 작성한 게시글만 조회 (user:read 로 조회하므로 본문 등은 제외) */
  async listBoards(targetIdx: bigint, query: AdminUserHistoryQueryDto) {
    const user = await this.prisma.user.findUnique({ where: { idx: targetIdx }, select: { idx: true } });
    if (!user) throw new AppException(ErrorCode.USER_NOT_FOUND, "사용자를 찾을 수 없습니다.", HttpStatus.NOT_FOUND);

    const page = query.page ?? 1;
    const where = { authorIdx: targetIdx };

    const [total, boards] = await this.prisma.$transaction([
      this.prisma.board.count({ where }),
      this.prisma.board.findMany({
        where,
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        orderBy: { createdAt: "desc" },
        select: { id: true, type: true, title: true, isHidden: true, isPinned: true, createdAt: true },
      }),
    ]);

    return {
      data: boards.map((b) => ({ ...b, id: b.id.toString() })),
      total,
      page,
      totalPages: Math.ceil(total / PAGE_SIZE),
    };
  }

  /** 해당 회원을 대상으로 한 어드민 작업만 조회 (user:read 로 조회하므로 관리자 IP 는 제외) */
  async listAuditLogs(targetIdx: bigint, query: AdminUserHistoryQueryDto) {
    const user = await this.prisma.user.findUnique({ where: { idx: targetIdx }, select: { idx: true } });
    if (!user) throw new AppException(ErrorCode.USER_NOT_FOUND, "사용자를 찾을 수 없습니다.", HttpStatus.NOT_FOUND);

    const result = await this.audit.list({
      targetType: "user",
      targetId: targetIdx.toString(),
      page: query.page ?? 1,
      limit: AUDIT_PAGE_SIZE,
    });
    return {
      ...result,
      items: result.items.map((log) => ({
        id: log.id,
        actorIdx: log.actorIdx,
        actorName: log.actorName,
        action: log.action,
        targetType: log.targetType,
        targetId: log.targetId,
        reason: log.reason,
        createdAt: log.createdAt,
        after: log.after,
      })),
    };
  }

  async suspendUser(targetIdx: bigint, dto: SuspendUserDto, actor: AuthUser, ip: string | undefined) {
    const user = await this.prisma.user.findUnique({ where: { idx: targetIdx } });
    if (!user) throw new AppException(ErrorCode.USER_NOT_FOUND, "사용자를 찾을 수 없습니다.", HttpStatus.NOT_FOUND);
    if (targetIdx === BigInt(actor.idx)) {
      throw new AppException(ErrorCode.FORBIDDEN, "자기 자신은 정지할 수 없습니다.", HttpStatus.FORBIDDEN);
    }
    await this.assertCanManageTarget(user, actor);

    const before = { status: user.status, suspendedUntil: user.suspendedUntil, suspendReason: user.suspendReason };
    const until = new Date(dto.until);
    // 과거 종료일시 거부 — 즉시 자동 해제되고 해제 기록이 정지보다 앞서 찍히는 것을 방지
    if (until.getTime() <= Date.now()) {
      throw new AppException(
        ErrorCode.INVALID_SUSPEND_UNTIL,
        "정지 종료일시는 현재 이후여야 합니다.",
        HttpStatus.BAD_REQUEST,
      );
    }

    await this.prisma.user.update({
      where: { idx: targetIdx },
      data: { status: "suspended", suspendedUntil: until, suspendReason: dto.reason },
    });

    this.audit.log({
      actorIdx: actor.idx,
      action: "user.suspend",
      targetType: "user",
      targetId: targetIdx.toString(),
      before,
      after: { status: "suspended", suspendedUntil: until, suspendReason: dto.reason },
      reason: dto.reason,
      ip,
    });

    return { success: true };
  }

  async unsuspendUser(targetIdx: bigint, actor: AuthUser, ip: string | undefined) {
    const user = await this.prisma.user.findUnique({ where: { idx: targetIdx } });
    if (!user) throw new AppException(ErrorCode.USER_NOT_FOUND, "사용자를 찾을 수 없습니다.", HttpStatus.NOT_FOUND);

    const before = { status: user.status, suspendedUntil: user.suspendedUntil };
    const notSuspended = () =>
      new AppException(ErrorCode.CONFLICT, "정지된 회원만 해제할 수 있습니다.", HttpStatus.CONFLICT);
    if (user.status !== "suspended") throw notSuspended();

    // 조회 후 상태가 바뀐 경우(자동 해제 등)를 막기 위해 DB 기준으로 다시 확인
    const { count } = await this.prisma.user.updateMany({
      where: { idx: targetIdx, status: "suspended" },
      data: { status: "active", suspendedUntil: null, suspendReason: null },
    });
    if (count === 0) throw notSuspended();

    this.audit.log({
      actorIdx: actor.idx,
      action: "user.unsuspend",
      targetType: "user",
      targetId: targetIdx.toString(),
      before,
      after: { status: "active" },
      ip,
    });

    return { success: true };
  }

  async forceLogout(targetIdx: bigint, actor: AuthUser, ip: string | undefined) {
    const user = await this.prisma.user.findUnique({ where: { idx: targetIdx } });
    if (!user) throw new AppException(ErrorCode.USER_NOT_FOUND, "사용자를 찾을 수 없습니다.", HttpStatus.NOT_FOUND);
    await this.assertCanManageTarget(user, actor);

    // refreshToken 무효화로 강제 로그아웃 처리
    await this.prisma.user.update({
      where: { idx: targetIdx },
      data: { refreshToken: null },
    });

    this.audit.log({
      actorIdx: actor.idx,
      action: "user.force_logout",
      targetType: "user",
      targetId: targetIdx.toString(),
      ip,
    });

    return { success: true };
  }

  async updateMembership(targetIdx: bigint, dto: UpdateMembershipDto, actor: AuthUser, ip: string | undefined) {
    const user = await this.prisma.user.findUnique({ where: { idx: targetIdx } });
    if (!user) throw new AppException(ErrorCode.USER_NOT_FOUND, "사용자를 찾을 수 없습니다.", HttpStatus.NOT_FOUND);

    if (dto.membershipTierId !== null) {
      const tier = await this.prisma.membershipTier.findUnique({ where: { id: BigInt(dto.membershipTierId) } });
      if (!tier) throw new AppException(ErrorCode.NOT_FOUND, "존재하지 않는 멤버십 등급입니다.", HttpStatus.NOT_FOUND);
    }

    const before = { membershipTierId: user.membershipTierId ? user.membershipTierId.toString() : null };

    await this.prisma.user.update({
      where: { idx: targetIdx },
      data: { membershipTierId: dto.membershipTierId !== null ? BigInt(dto.membershipTierId) : null },
    });

    this.audit.log({
      actorIdx: actor.idx,
      action: "user.membership_update",
      targetType: "user",
      targetId: targetIdx.toString(),
      before,
      after: { membershipTierId: dto.membershipTierId },
      ip,
    });

    return { success: true };
  }

  async adjustPoints(targetIdx: bigint, dto: AdjustPointDto, actor: AuthUser, ip: string | undefined) {
    if (dto.amount === 0) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, "0P 는 지급·차감할 수 없습니다.", HttpStatus.BAD_REQUEST);
    }

    // 잔액 잠금 → 증감 → 포인트 이력 기록을 한 트랜잭션으로 처리
    const { before, after } = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ point: number }[]>`
        SELECT point FROM users WHERE idx = ${targetIdx} FOR UPDATE`;
      if (rows.length === 0) {
        throw new AppException(ErrorCode.USER_NOT_FOUND, "사용자를 찾을 수 없습니다.", HttpStatus.NOT_FOUND);
      }
      const balance = Number(rows[0].point);
      if (balance + dto.amount < 0) {
        throw new AppException(
          ErrorCode.INSUFFICIENT_POINT,
          `포인트가 부족합니다. (보유 ${balance}P, 차감 ${-dto.amount}P)`,
          HttpStatus.BAD_REQUEST,
        );
      }
      if (balance + dto.amount > MAX_POINT_BALANCE) {
        throw new AppException(
          ErrorCode.VALIDATION_ERROR,
          `보유할 수 있는 최대 포인트를 넘습니다. (보유 ${balance}P, 지급 ${dto.amount}P)`,
          HttpStatus.BAD_REQUEST,
        );
      }
      await tx.user.update({
        where: { idx: targetIdx },
        data: { point: { increment: dto.amount } },
      });
      await tx.pointHistory.create({
        data: { userIdx: targetIdx, amount: dto.amount, reason: "ADMIN_ADJUST", memo: dto.reason },
      });
      return { before: balance, after: balance + dto.amount };
    });

    this.audit.log({
      actorIdx: actor.idx,
      action: "user.point_adjust",
      targetType: "user",
      targetId: targetIdx.toString(),
      before: { point: before },
      after: { point: after, amount: dto.amount, reason: dto.reason },
      reason: dto.reason,
      ip,
    });

    return { success: true, amount: dto.amount, reason: dto.reason, point: after };
  }
}
