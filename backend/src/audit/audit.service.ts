import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { Prisma } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import type {
  AuditLogDetailDto,
  AuditLogItemDto,
  AuditLogListResponseDto,
  AuditLogQueryDto,
} from "./dto/audit-log.dto";

/** 시스템 자동 처리(예전 정지 자동 해제 기록)의 actorIdx — 실제 회원 idx는 1부터 */
export const SYSTEM_ACTOR_IDX = 0;
const SYSTEM_ACTOR_NAME = "시스템";

export interface AuditLogEntry {
  actorIdx: number;
  action: string;       // 예: "user.suspend", "card_discount.update"
  targetType: string;   // 예: "user", "card_discount"
  targetId: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
  ip?: string;
}

// Prisma 행 등에 포함된 BigInt 를 문자열로 직렬화해 JSON.stringify 오류 방지
function bigIntReplacer(_key: string, value: unknown): unknown {
  return typeof value === "bigint" ? value.toString() : value;
}

function toJsonValue(v: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(v, bigIntReplacer)) as Prisma.InputJsonValue;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger("AUDIT");

  constructor(private readonly prisma: PrismaService) {}

  /**
   * 감사 로그를 기록한다.
   *  1) Winston AUDIT 컨텍스트로 JSON 한 줄 — audit-YYYYMMDD.log 에 라우팅됨.
   *  2) admin_audit_logs DB 저장 — fire-and-forget. 실패해도 어드민 작업 자체는 막지 않는다.
   *  전체를 try/catch 로 감싸 어떤 경우에도 예외가 호출부로 나가지 않는다.
   */
  log(entry: AuditLogEntry): void {
    try {
      this.logger.log(JSON.stringify(entry, bigIntReplacer));

      this.prisma.adminAuditLog
        .create({
          data: {
            actorIdx: BigInt(entry.actorIdx),
            action: entry.action,
            targetType: entry.targetType,
            targetId: entry.targetId,
            before: entry.before !== undefined ? toJsonValue(entry.before) : undefined,
            after:  entry.after  !== undefined ? toJsonValue(entry.after)  : undefined,
            reason: entry.reason,
            ip: entry.ip,
          },
        })
        .catch((err: Error) => {
          this.logger.error(
            `audit DB 저장 실패 [${entry.action}]: ${err.message}`,
          );
        });
    } catch (err) {
      this.logger.error(
        `audit 로그 실패 [${entry.action}]: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /** extraWhere: 쿼리 파라미터로 표현할 수 없는 추가 조건 */
  async list(
    query: AuditLogQueryDto,
    extraWhere: Prisma.AdminAuditLogWhereInput = {},
  ): Promise<AuditLogListResponseDto> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;

    const where: Prisma.AdminAuditLogWhereInput = {
      ...extraWhere,
      ...(query.actor ? { actorIdx: BigInt(query.actor) } : {}),
      ...(query.targetType ? { targetType: query.targetType } : {}),
      ...(query.targetId ? { targetId: query.targetId } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...((query.from || query.to) ? {
        createdAt: {
          ...(query.from ? { gte: new Date(query.from) } : {}),
          ...(query.to   ? { lte: new Date(query.to)   } : {}),
        },
      } : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.adminAuditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
        select: {
          id: true,
          actorIdx: true,
          action: true,
          targetType: true,
          targetId: true,
          reason: true,
          ip: true,
          createdAt: true,
          after: true,
        },
      }),
      this.prisma.adminAuditLog.count({ where }),
    ]);

    // 처리 어드민 이름 조회 (감사 로그 ↔ users 관계 없음 → 별도 조회)
    const actorIdxs = [...new Set(rows.map((r) => r.actorIdx))];
    const actors = actorIdxs.length
      ? await this.prisma.user.findMany({
          where: { idx: { in: actorIdxs } },
          select: { idx: true, name: true },
        })
      : [];
    const actorNameMap = new Map(actors.map((a) => [a.idx.toString(), a.name]));

    const items: AuditLogItemDto[] = rows.map((r) => ({
      id: r.id.toString(),
      actorIdx: Number(r.actorIdx),
      actorName:
        Number(r.actorIdx) === SYSTEM_ACTOR_IDX
          ? SYSTEM_ACTOR_NAME
          : (actorNameMap.get(r.actorIdx.toString()) ?? null),
      after: r.after,
      action: r.action,
      targetType: r.targetType,
      targetId: r.targetId,
      reason: r.reason,
      ip: r.ip,
      createdAt: r.createdAt,
    }));

    return { items, total, page, totalPages: Math.ceil(total / limit) };
  }

  async get(id: string): Promise<AuditLogDetailDto> {
    const row = await this.prisma.adminAuditLog.findUnique({
      where: { id: BigInt(id) },
    });
    if (!row) throw new NotFoundException("감사 로그를 찾을 수 없습니다.");
    const actor = await this.prisma.user.findUnique({
      where: { idx: row.actorIdx },
      select: { name: true },
    });
    return {
      id: row.id.toString(),
      actorIdx: Number(row.actorIdx),
      actorName:
        Number(row.actorIdx) === SYSTEM_ACTOR_IDX ? SYSTEM_ACTOR_NAME : (actor?.name ?? null),
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      reason: row.reason,
      ip: row.ip,
      createdAt: row.createdAt,
      before: row.before,
      after: row.after,
    };
  }

  // 매월 1일 00:05 — 1년 지난 감사 로그 삭제
  @Cron("5 0 1 * *")
  async pruneOldLogs(): Promise<void> {
    const cutoff = new Date();
    cutoff.setFullYear(cutoff.getFullYear() - 1);
    const { count } = await this.prisma.adminAuditLog.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });
    if (count > 0) {
      this.logger.log(
        `오래된 감사 로그 ${count}건 삭제 (기준: ${cutoff.toISOString()})`,
      );
    }
  }
}
