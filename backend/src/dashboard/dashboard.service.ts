// @role: features/dashboard
// @rule: 어드민 대시보드 집계 쿼리만 담당
import { BadRequestException, Injectable } from "@nestjs/common";
import { activeUserWhere } from "../auth/helpers/check-suspension";
import { PrismaService } from "../prisma/prisma.service";
import { ACTIVE } from "../seat/seat.constants";
import { TravelStatService } from "../travel-stat/travel-stat.service";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function toDateRange(from: string | undefined, to: string | undefined, maxDays: number): { start: Date; end: Date } {
  const kstNow = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const todayStr = kstNow.toISOString().slice(0, 10).replace(/-/g, "");
  const f = from ?? todayStr;
  const t = to ?? todayStr;
  const start = new Date(`${f.slice(0, 4)}-${f.slice(4, 6)}-${f.slice(6, 8)}T00:00:00+09:00`);
  const end = new Date(`${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}T23:59:59+09:00`);
  if (start > end) {
    throw new BadRequestException("from 은 to 보다 클 수 없습니다.");
  }
  const diffDays = Math.ceil((end.getTime() - start.getTime()) / MS_PER_DAY);
  if (diffDays > maxDays) {
    throw new BadRequestException(`조회 기간은 최대 ${maxDays}일입니다.`);
  }
  return { start, end };
}

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly travelStats: TravelStatService,
  ) {}

  async getSummary(from?: string, to?: string) {
    const { start, end } = toDateRange(from, to, 92);
    const now = new Date();
    const h24ago = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    // schedulerRunLog 기반 stale 검사 (일·월 주기 잡 — 성공 로그 있음)
    const LOG_STALE_THRESHOLDS: Record<string, number> = {
      "station-sync":        26 * 60 * 60 * 1000,      // 26시간 (일 1회)
      "train-time-sync":     26 * 60 * 60 * 1000,      // 26시간 (일 1회)
      "notification-rotate": 33 * 24 * 60 * 60 * 1000, // 33일 (월 1회)
      "notification-drop":   33 * 24 * 60 * 60 * 1000, // 33일 (월 1회)
    };

    // scheduler_job_settings.lastSuccessAt 기반 stale 검사 (분 단위 잡 — 실패만 로그)
    const SETTINGS_STALE_THRESHOLDS: Record<string, number> = {
      "seat-change-expire": 10 * 60 * 1000, // 10분 (분 1회)
      "seat-hold-expire":   10 * 60 * 1000, // 10분 (분 1회)
    };

    const [
      reservationStats,
      returnStats,
      cancelStats,
      newUsers,
      activeUsers,
      seatChangeStats,
      pendingReports,
      schedulerFailures,
      lastSuccessLogs,
      minuteJobSettings,
      popularRoutes,
      popularDestinations,
    ] = await Promise.all([
      // 기간 내 구매 행 수·금액 합계 (isReturn: false = 구매 행)
      this.prisma.orderHistory.aggregate({
        where: { isReturn: false, createdAt: { gte: start, lte: end } },
        _count: { id: true },
        _sum: { finalPrice: true },
      }),

      // 기간 내 반환(환불) 행 금액 합계 (isReturn: true = 반환 행)
      this.prisma.orderHistory.aggregate({
        where: { isReturn: true, createdAt: { gte: start, lte: end } },
        _sum: { finalPrice: true },
      }),

      // 기간 내 생성된 예매 중 취소된 주문 수 (orderId distinct)
      this.prisma.reservation
        .findMany({
          where: { createdAt: { gte: start, lte: end }, canceledAt: { gt: ACTIVE } },
          select: { orderId: true },
          distinct: ["orderId"],
        })
        .then((rows) => rows.length),

      // 기간 내 신규 가입
      this.prisma.user.count({
        where: { createdAt: { gte: start, lte: end } },
      }),

      // 활성 사용자 (기간 내 로그인한 유저)
      this.prisma.user.count({
        where: {
          ...activeUserWhere(now),
          lastLoginAt: { gte: start, lte: end },
        },
      }),

      // 좌석 변경 요청 수·수락률 (전체 조회 — 요청 수는 PENDING 포함, 수락률 분모는 처리 완료 건만)
      this.prisma.seatChangeRequest.groupBy({
        by: ["status"],
        where: { createdAt: { gte: start, lte: end } },
        _count: { id: true },
      }),

      // 미처리 신고 수
      this.prisma.report.count({
        where: { status: { in: ["RECEIVED", "REVIEWING"] } },
      }),

      // 최근 24시간 스케줄러 실패 수
      this.prisma.schedulerRunLog.count({
        where: { status: "FAILED", startedAt: { gte: h24ago } },
      }),

      // 일·월 주기 job별 마지막 성공 로그 (schedulerRunLog)
      this.prisma.schedulerRunLog.findMany({
        where: {
          jobName: { in: Object.keys(LOG_STALE_THRESHOLDS) },
          status: "SUCCESS",
        },
        orderBy: { runId: "desc" },
        distinct: ["jobName"],
        select: { jobName: true, endedAt: true },
      }),

      // 분 단위 job의 마지막 성공 시각 (scheduler_job_settings.lastSuccessAt)
      this.prisma.schedulerJobSetting.findMany({
        where: { name: { in: Object.keys(SETTINGS_STALE_THRESHOLDS) } },
        select: { name: true, lastSuccessAt: true },
      }),

      // 인기 노선 (출발 → 도착) top 5
      this.prisma.orderHistory.groupBy({
        by: ["startStationForView", "endStationForView"],
        where: { isReturn: false, createdAt: { gte: start, lte: end } },
        _count: { id: true },
        orderBy: { _count: { id: "desc" } },
        take: 5,
      }),

      // 인기 목적지 top 5
      this.travelStats.list(),
    ]);

    const totalReservations = reservationStats._count.id;
    const totalRevenue = (reservationStats._sum.finalPrice ?? 0) - (returnStats._sum.finalPrice ?? 0);
    const cancelRate = totalReservations > 0
      ? Math.round((cancelStats / totalReservations) * 100 * 10) / 10
      : 0;

    const logSuccessMap = new Map(lastSuccessLogs.map((l) => [l.jobName, l.endedAt]));
    const settingsSuccessMap = new Map(minuteJobSettings.map((s) => [s.name, s.lastSuccessAt]));

    const staleJobs = [
      ...Object.entries(LOG_STALE_THRESHOLDS).filter(([jobName, maxMs]) => {
        const lastSuccess = logSuccessMap.get(jobName);
        if (!lastSuccess) return true;
        return now.getTime() - lastSuccess.getTime() > maxMs;
      }),
      ...Object.entries(SETTINGS_STALE_THRESHOLDS).filter(([jobName, maxMs]) => {
        const lastSuccess = settingsSuccessMap.get(jobName);
        if (!lastSuccess) return true;
        return now.getTime() - lastSuccess.getTime() > maxMs;
      }),
    ].map(([jobName]) => jobName);

    const changeTotal = seatChangeStats.reduce((s, g) => s + g._count.id, 0);
    const changeAccepted = seatChangeStats.find((g) => g.status === "ACCEPTED")?._count.id ?? 0;
    const changeRejected = seatChangeStats.find((g) => g.status === "REJECTED")?._count.id ?? 0;
    const changeDone = changeAccepted + changeRejected;
    const changeAcceptRate = changeDone > 0
      ? Math.round((changeAccepted / changeDone) * 100 * 10) / 10
      : 0;

    return {
      period: { from: from ?? "today", to: to ?? "today" },
      reservations: {
        count: totalReservations,
        revenue: Number(totalRevenue),
        cancelCount: cancelStats,
        cancelRate,
      },
      users: {
        newCount: newUsers,
        activeCount: activeUsers,
      },
      seatChanges: {
        total: changeTotal,
        acceptRate: changeAcceptRate,
      },
      pendingReports,
      scheduler: {
        failures24h: schedulerFailures,
        staleJobs,
      },
      popularRoutes: popularRoutes.map((r) => ({
        dep: r.startStationForView,
        arr: r.endStationForView,
        count: r._count.id,
      })),
      popularDestinations: popularDestinations.slice(0, 5).map((s) => ({
        destination: s.destination,
        count: s.totalCount,
      })),
    };
  }

  async getHourlyReservations(from?: string, to?: string) {
    const { start, end } = toDateRange(from, to, 31);

    const rows = await this.prisma.orderHistory.findMany({
      where: {
        createdAt: { gte: start, lte: end },
        isReturn: false,
      },
      select: { createdAt: true, finalPrice: true },
    });

    // KST 기준 시간대별 집계
    const byHour: Record<number, { count: number; revenue: number }> = {};
    for (let h = 0; h < 24; h++) byHour[h] = { count: 0, revenue: 0 };

    for (const row of rows) {
      const kstHour = new Date(row.createdAt.getTime() + 9 * 60 * 60 * 1000).getUTCHours();
      byHour[kstHour].count += 1;
      byHour[kstHour].revenue += row.finalPrice;
    }

    return {
      period: { from: from ?? "today", to: to ?? "today" },
      hourly: Array.from({ length: 24 }, (_, h) => ({
        hour: h,
        count: byHour[h].count,
        revenue: byHour[h].revenue,
      })),
    };
  }
}
