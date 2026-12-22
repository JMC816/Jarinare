import { CommentService } from "./comment.service";

describe("CommentService — 숨긴 글 동작 차단 (POST_HIDDEN)", () => {
  const user = { idx: 3, email: "u@u.com", role: "user" } as any;
  const hidden = { status: 404, code: "POST_HIDDEN", message: "숨겨진 게시물입니다." };

  function make(board: { isHidden: boolean } | null) {
    const prisma: any = {
      board: { findUnique: jest.fn().mockResolvedValue(board) },
      comment: { findUnique: jest.fn().mockResolvedValue({ boardId: 1n }), create: jest.fn() },
      $transaction: jest.fn(),
    };
    const notification = { createInTx: jest.fn(), deliver: jest.fn() };
    return { prisma, service: new CommentService(prisma, notification as any, {} as any) };
  }

  it("숨긴 글에 댓글 쓰기", async () => {
    const { service, prisma } = make({ isHidden: true });
    await expect(service.create({ boardId: 1, content: "내용" } as any, user)).rejects.toMatchObject(hidden);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("숨긴 글의 댓글 좋아요", async () => {
    const { service, prisma } = make({ isHidden: true });
    await expect(service.toggleLike({ commentId: 5 } as any, user)).rejects.toMatchObject(hidden);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
