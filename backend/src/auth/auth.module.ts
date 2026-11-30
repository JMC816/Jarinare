import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { JwtModule } from "@nestjs/jwt";
import { AppConfigService } from "../config/app-config.service";
import { ConfigModule } from "../config/config.module";
import { UsersModule } from "../users/users.module";
import { PrismaModule } from "../prisma/prisma.module";
import { AuditModule } from "../audit/audit.module";
import { RolePermissionsModule } from "../role-permissions/role-permissions.module";
import { JwtAuthGuard } from "./guards/jwt-auth.guard";
import { PermissionsGuard } from "./guards/permissions.guard";
import { OAuthController } from "./oauth.controller";
import { AuthService } from "./auth.service";

@Module({
  imports: [
    UsersModule,
    PrismaModule,
    RolePermissionsModule,
    AuditModule,
    JwtModule.registerAsync({
      global: true,
      imports: [ConfigModule],
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        secret: config.jwtSecret,
        signOptions: { expiresIn: config.jwtExpiresIn as never },
      }),
    }),
  ],
  controllers: [OAuthController],
  providers: [
    AuthService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
  // 소셜 로그인(카카오·구글·깃허브)에서 토큰 발급에 재사용한다.
  exports: [AuthService],
})
export class AuthModule {}
