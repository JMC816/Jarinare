import { HttpStatus } from "@nestjs/common";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService, SYSTEM_ACTOR_IDX } from "../../audit/audit.service";

export interface SuspensionState {
  idx: bigint;
  status: string;
  suspendedUntil: Date | null;
  suspendReason?: string | null;
}

/**
 * 만료된 정지를 active 로 되돌리고 시스템 감사 로그를 남긴다 (접속 시 확인·스케줄러 공용).
 * 동시 처리 중 실제로 해제한 1건만 기록하며, 기록 시각은 정지 종료일시로 맞춘다.
 */
export async function releaseExpiredSuspension(
  user: SuspensionState,
  prisma: PrismaService,
  audit: AuditService,
): Promise<boolean> {
  // 해제 직전 DB 기준으로 만료 여부 재확인 — 조회 후 다시 정지된 회원은 풀지 않음
  const { count } = await prisma.user.updateMany({
    where: { idx: user.idx, status: "suspended", suspendedUntil: { lte: new Date() } },
    data: { status: "active", suspendedUntil: null, suspendReason: null },
  });
  if (count === 0) return false;

  audit.log({
    actorIdx: SYSTEM_ACTOR_IDX,
    action: "user.unsuspend",
    targetType: "user",
    targetId: user.idx.toString(),
    before: {
      status: "suspended",
      suspendedUntil: user.suspendedUntil,
      suspendReason: user.suspendReason ?? null,
    },
    after: { status: "active" },
    reason: "정지 기간 만료 자동 해제",
    createdAt: user.suspendedUntil ?? undefined,
  });
  return true;
}

export async function checkSuspension(
  user: SuspensionState,
  prisma: PrismaService,
  audit: AuditService,
): Promise<void> {
  if (user.status !== "suspended") return;

  if (user.suspendedUntil && user.suspendedUntil <= new Date()) {
    await releaseExpiredSuspension(user, prisma, audit);
    return;
  }

  throw new AppException(
    ErrorCode.ACCOUNT_SUSPENDED,
    "정지된 계정입니다. 고객센터에 문의해 주세요.",
    HttpStatus.FORBIDDEN,
  );
}
