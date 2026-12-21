import { Module } from "@nestjs/common";
import { PrismaModule } from "../prisma/prisma.module";
import { AuditModule } from "../audit/audit.module";
import { RolePermissionsModule } from "../role-permissions/role-permissions.module";
import { AdminUsersController } from "./admin-users.controller";
import { AdminUsersService } from "./admin-users.service";

@Module({
  imports: [PrismaModule, AuditModule, RolePermissionsModule],
  controllers: [AdminUsersController],
  providers: [AdminUsersService],
  // 신고 처리 화면의 작성자 정지가 suspendUser 를 그대로 쓴다
  exports: [AdminUsersService],
})
export class AdminUsersModule {}
