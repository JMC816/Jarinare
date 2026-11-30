import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { UsersModule } from "../users/users.module";
import { KakaoController } from "./kakao.controller";
import { KakaoService } from "./kakao.service";

@Module({
  imports: [AuthModule, UsersModule],
  controllers: [KakaoController],
  providers: [KakaoService],
})
export class KakaoModule {}
