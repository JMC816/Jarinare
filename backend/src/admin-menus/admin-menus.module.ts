import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { PrismaModule } from "../prisma/prisma.module";
import { AdminMenusController } from "./admin-menus.controller";
import { AdminMenusService } from "./admin-menus.service";

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [AdminMenusController],
  providers: [AdminMenusService],
  exports: [AdminMenusService],
})
export class AdminMenusModule {}
