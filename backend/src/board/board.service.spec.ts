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
