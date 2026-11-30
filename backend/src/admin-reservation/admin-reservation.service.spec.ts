import { ACTIVE } from "../seat/seat.constants";
import { AdminReservationService } from "./admin-reservation.service";

const NAME = "홍길동";
const EMAIL = "hong@example.com";

const row = {
  id: 1n, tripId: 2n, userIdx: 3n, orderId: "order-1", carNo: 1, seatId: "1A",
  price: 10000, canceledAt: ACTIVE, createdAt: new Date("2026-12-01T00:00:00.000Z"),
};

/** 실제 Prisma 처럼 include 로 요청한 관계만 응답에 포함 */
function query({ include }: { include?: Record<string, unknown> }) {
  return {
    ...row,
    ...(include?.user ? { user: { name: NAME, email: EMAIL } } : {}),
    ...(include?.trip ? { trip: { trainNo: "101", depName: "서울", arrName: "부산" } } : {}),
  };
}

function makeService() {
  const prisma = {
    reservation: {
      count: jest.fn().mockResolvedValue(1),
      findMany: jest.fn((args: { include?: Record<string, unknown> }) => Promise.resolve([query(args)])),
      findUnique: jest.fn((args: { include?: Record<string, unknown> }) => Promise.resolve(query(args))),
    },
    $transaction: jest.fn((queries: Promise<unknown>[]) => Promise.all(queries)),
  };
  return new AdminReservationService(prisma as never, { log: jest.fn() } as never);
}

describe("AdminReservationService — 예매자 개인정보 미노출", () => {
  it("목록 응답에 회원 이름·이메일이 없고 화면에 쓰는 값은 유지된다", async () => {
    const res = await makeService().listReservations({ userIdx: "3" });

    expect(res.data[0]).not.toHaveProperty("user");
    expect(JSON.stringify(res)).not.toContain(NAME);
    expect(JSON.stringify(res)).not.toContain(EMAIL);
    expect(res.data[0]).toMatchObject({
      id: "1", userIdx: "3", orderId: "order-1", status: "active", trip: { trainNo: "101" },
    });
  });

  it("상세 응답에 회원 이름·이메일이 없고 나머지 값은 유지된다", async () => {
    const res = await makeService().getReservation(1n);

    expect(res).not.toHaveProperty("user");
    expect(JSON.stringify(res)).not.toContain(NAME);
    expect(JSON.stringify(res)).not.toContain(EMAIL);
    expect(res).toMatchObject({ id: "1", userIdx: "3", status: "active", trip: { trainNo: "101" } });
  });
});
