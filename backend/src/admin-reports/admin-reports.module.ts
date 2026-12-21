import { Module } from "@nestjs/common";
import { ThrottlerModule } from "@nestjs/throttler";
import { PrismaModule } from "../prisma/prisma.module";
import { AuditModule } from "../audit/audit.module";
import { AdminUsersModule } from "../admin-users/admin-users.module";
import { RolePermissionsModule } from "../role-permissions/role-permissions.module";
import { AdminReportsController } from "./admin-reports.controller";
import { ReportsController } from "./reports.controller";
import { AdminReportsService } from "./admin-reports.service";
import { reportThrottleOptions } from "./report-throttle";

@Module({
  imports: [
    PrismaModule,
    AuditModule,
    AdminUsersModule,
    RolePermissionsModule,
    // 신고 접수(POST /reports)에만 ThrottlerGuard 를 건다 — 전역 가드 아님
    ThrottlerModule.forRoot(reportThrottleOptions),
  ],
  controllers: [AdminReportsController, ReportsController],
  providers: [AdminReportsService],
})
export class AdminReportsModule {}
