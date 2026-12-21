import { HttpStatus, Logger } from "@nestjs/common";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import type { Prisma } from "../../generated/prisma/client";
import type { PrismaService } from "../../prisma/prisma.service";

const logger = new Logger("Suspension");

export interface SuspensionState {
  suspendedUntil: Date | null;
  /** 있으면 안내 문구에 사유를 함께 보여준다 */
  suspendReason?: string | null;
}

/** 관리자 비활성화(admin-roles)가 정지 값으로 저장하는 사유 — 사용자에게 그대로 보여주지 않는다 */
export const ADMIN_DEACTIVATED_REASON = "admin_deactivated";

/** 이 시각 이후로 끝나는 정지는 "무기한" 으로 안내 (비활성화는 2099-12-31 로 저장) */
const INDEFINITE_FROM = new Date("2099-01-01T00:00:00Z");

/** KST 기준 "2026.12.31 23:59" */
function formatKst(date: Date): string {
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${kst.getUTCFullYear()}.${pad(kst.getUTCMonth() + 1)}.${pad(kst.getUTCDate())} ${pad(kst.getUTCHours())}:${pad(kst.getUTCMinutes())}`;
}

/** 정지 안내 문구 — 줄마다 사유·종료일시를 붙인다 */
export function suspensionMessage(user: SuspensionState): string {
  if (user.suspendReason === ADMIN_DEACTIVATED_REASON) {
    return ["비활성화된 관리자 계정입니다.", "최고 관리자에게 문의해 주세요."].join("\n");
  }
  const lines = ["정지된 계정입니다."];
  if (user.suspendReason) lines.push(`정지 사유: ${user.suspendReason}`);
  if (user.suspendedUntil) {
    const until = user.suspendedUntil >= INDEFINITE_FROM ? "무기한" : formatKst(user.suspendedUntil);
    lines.push(`정지 종료: ${until}`);
  }
  lines.push("고객센터에 문의해 주세요.");
  return lines.join("\n");
}

/**
 * 현재 정지 중인지 종료일시(suspendedUntil)만으로 판단한다.
 *  - null: 정지 아님
 *  - 현재 시각 < 종료일시: 정지 중
 *  - 현재 시각 >= 종료일시: 정지 끝남
 * 기간이 끝나도 값을 정리하기 전까지 DB 의 status 는 suspended 로 남으므로 status 로 판단하지 않는다.
 */
export function isSuspended(user: SuspensionState, now = new Date()): boolean {
  return user.suspendedUntil !== null && now < user.suspendedUntil;
}

/** 현재 정지 중인 회원 조회 조건 (isSuspended 와 같은 기준) */
export function suspendedUserWhere(now = new Date()): Prisma.UserWhereInput {
  return { suspendedUntil: { gt: now } };
}

/** 정상 회원 조회 조건 — 정지 기간이 끝난 회원 포함, 탈퇴 회원 제외 */
export function activeUserWhere(now = new Date()): Prisma.UserWhereInput {
  return {
    status: { not: "withdrawn" },
    OR: [{ suspendedUntil: null }, { suspendedUntil: { lte: now } }],
  };
}

/** 값을 정리할 회원 — 정지 기간이 끝났고 탈퇴하지 않은 회원 */
const expiredUserWhere = (now: Date) =>
  ({ status: { not: "withdrawn" }, suspendedUntil: { lte: now } }) satisfies Prisma.UserWhereInput;

const CLEARED_SUSPENSION = { status: "active", suspendedUntil: null, suspendReason: null };

/** 정리 실패는 로그만 남긴다 — 정리는 해제 조건이 아니므로 접속·조회를 막지 않음 */
function logClearFailure(target: string, e: unknown): void {
  logger.error(`만료된 정지 값 정리 실패 (${target}): ${e instanceof Error ? e.message : String(e)}`);
}

/**
 * 정지 중이면 403. 정지 기간이 끝났으면 DB 에 남은 정지 값을 지우고 통과시킨다.
 * 감사 로그는 남기지 않는다.
 */
export async function checkSuspension(
  user: SuspensionState & { idx: bigint },
  prisma: PrismaService,
): Promise<void> {
  const now = new Date();
  if (isSuspended(user, now)) {
    throw new AppException(
      ErrorCode.ACCOUNT_SUSPENDED,
      suspensionMessage(user),
      HttpStatus.FORBIDDEN,
    );
  }
  if (user.suspendedUntil === null) return;

  try {
    await prisma.user.updateMany({
      // 조회 후 다시 정지된 회원은 지우지 않도록 종료일시를 다시 확인
      where: { idx: user.idx, ...expiredUserWhere(now) },
      data: CLEARED_SUSPENSION,
    });
  } catch (e) {
    logClearFailure(`idx=${user.idx}`, e);
  }
}
