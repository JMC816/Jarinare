// @role: board helper
// @rule: 숨긴 글(신고 처리·게시판 관리)에 대한 사용자 동작 차단 — 좋아요·공유·즐겨찾기·읽음·댓글·신고가 같은 기준을 쓴다
import { HttpStatus } from "@nestjs/common";
import { AppException } from "../common/errors/app.exception";
import { ErrorCode } from "../common/errors/error-code";
import type { PrismaService } from "../prisma/prisma.service";

export const POST_HIDDEN_MESSAGE = "숨겨진 게시물입니다.";

/** 숨긴 글 예외 — 화면은 code(POST_HIDDEN)를 보고 안내 후 글에서 내보낸다 */
export function postHiddenException(): AppException {
  return new AppException(ErrorCode.POST_HIDDEN, POST_HIDDEN_MESSAGE, HttpStatus.NOT_FOUND);
}

/** 글이 없으면 404 POST_NOT_FOUND, 숨긴 글이면 404 POST_HIDDEN */
export async function assertPostVisible(prisma: PrismaService, boardId: bigint): Promise<void> {
  const board = await prisma.board.findUnique({ where: { id: boardId }, select: { isHidden: true } });
  if (!board) {
    throw new AppException(ErrorCode.POST_NOT_FOUND, "게시물을 찾을 수 없습니다.", HttpStatus.NOT_FOUND);
  }
  if (board.isHidden) throw postHiddenException();
}
