import { BoardService } from "./board.service";

describe("BoardService.getTopPosts", () => {
  it("숨긴 글은 조회 조건에서 제외하고 점수 순으로 자른다", async () => {
    const board = (id: bigint, viewCount: number) => ({
      id, title: `글${id}`, type: "FREE", liked: 0n, shareCount: 0, viewCount,
      author: { name: "작성자" }, _count: { bookmarks: 0 },
    });
    const prisma: any = {
      board: { findMany: jest.fn().mockResolvedValue([board(1n, 5), board(2n, 50), board(3n, 10)]) },
    };
    const service = new BoardService(prisma, {} as any, {} as any);

    const top = await service.getTopPosts(2);

    expect(prisma.board.findMany.mock.calls[0][0].where).toEqual({ isHidden: { not: true } });
    expect(top.map((t) => t.id)).toEqual([2, 3]);
    expect(top[0].type).toBe("free");
  });
});

describe("BoardService.getCounts", () => {
  it("게시판 종류별 글 수에서 숨긴 글을 뺀다", async () => {
    const prisma: any = { board: { count: jest.fn().mockResolvedValue(3) } };
    const service = new BoardService(prisma, {} as any, {} as any);

    expect(await service.getCounts()).toEqual({ free: 3, notice: 3, event: 3, review: 3 });
    expect(prisma.board.count).toHaveBeenCalledTimes(4);
    for (const [arg] of prisma.board.count.mock.calls) {
      expect(arg.where.isHidden).toEqual({ not: true });
    }
  });
});

describe("BoardService — 숨긴 글 동작 차단 (POST_HIDDEN)", () => {
  const user = { idx: 3, email: "u@u.com", role: "user" } as any;
  function make(board: { isHidden: boolean } | null) {
    const prisma: any = {
      board: { findUnique: jest.fn().mockResolvedValue(board), update: jest.fn() },
      boardShare: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn() },
      boardRead: { upsert: jest.fn() },
      boardBookmark: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn(), delete: jest.fn() },
      boardLike: { findUnique: jest.fn() },
      $transaction: jest.fn(),
    };
    return { prisma, service: new BoardService(prisma, {} as any, {} as any) };
  }
  const hidden = { status: 404, code: "POST_HIDDEN", message: "숨겨진 게시물입니다." };

  it("좋아요", async () => {
    const { service, prisma } = make({ isHidden: true });
    await expect(service.toggleLike({ boardId: 1 } as any, user)).rejects.toMatchObject(hidden);
    expect(prisma.boardLike.findUnique).not.toHaveBeenCalled();
  });

  it("공유", async () => {
    const { service, prisma } = make({ isHidden: true });
    await expect(service.incrementShare(1, user)).rejects.toMatchObject(hidden);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("읽음 표시 (상세 열기)", async () => {
    const { service, prisma } = make({ isHidden: true });
    await expect(service.markRead(1, user)).rejects.toMatchObject(hidden);
    expect(prisma.boardRead.upsert).not.toHaveBeenCalled();
  });

  it("즐겨찾기 추가는 막고, 해제는 허용", async () => {
    const { service, prisma } = make({ isHidden: true });
    await expect(service.toggleBookmark({ boardId: 1 } as any, user)).rejects.toMatchObject(hidden);
    expect(prisma.boardBookmark.create).not.toHaveBeenCalled();

    prisma.boardBookmark.findUnique.mockResolvedValue({ boardId: 1n });
    await expect(service.toggleBookmark({ boardId: 1 } as any, user)).resolves.toEqual({ bookmarked: false });
    expect(prisma.boardBookmark.delete).toHaveBeenCalled();
  });

  it("없는 글이면 POST_NOT_FOUND", async () => {
    const { service } = make(null);
    await expect(service.markRead(1, user)).rejects.toMatchObject({ status: 404, code: "POST_NOT_FOUND" });
  });

  it("보이는 글이면 그대로 처리", async () => {
    const { service, prisma } = make({ isHidden: false });
    await service.markRead(1, user);
    expect(prisma.boardRead.upsert).toHaveBeenCalled();
  });
});
