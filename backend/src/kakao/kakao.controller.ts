import { Body, Controller, HttpCode, HttpStatus, Post, Res } from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { Public } from "../auth/decorators/public.decorator";
import { setRefreshCookie } from "../auth/helpers/refresh-cookie";
import { AppConfigService } from "../config/app-config.service";
import {
  KakaoLoginResponseDto,
  KakaoTokenResponseDto,
} from "./dto/kakao-response.dto";
import { KakaoTokenDto } from "./dto/kakao-token.dto";
import { KakaoService } from "./kakao.service";

@ApiTags("auth-kakao")
@Controller("oauth/kakao")
export class KakaoController {
  constructor(
    private readonly kakaoService: KakaoService,
    private readonly config: AppConfigService,
  ) {}

  @Public()
  @Post("token")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "카카오 인가 코드 → 토큰 교환",
    description:
      "client_secret 을 서버에서만 사용해 카카오 토큰을 교환한다.",
  })
  @ApiOkResponse({ type: KakaoTokenResponseDto })
  token(@Body() dto: KakaoTokenDto): Promise<KakaoTokenResponseDto> {
    return this.kakaoService.exchangeToken(dto);
  }

  @Public()
  @Post("login")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "카카오 로그인 (JWT 발급)",
    description:
      "id_token 을 검증한 뒤 JWT 액세스 토큰을 발급하고, 사용자 기본 데이터를 보장한다.",
  })
  @ApiOkResponse({ type: KakaoLoginResponseDto })
  async login(
    @Body() dto: KakaoTokenDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<KakaoLoginResponseDto> {
    const { accessToken, refreshToken } = await this.kakaoService.login(dto);
    setRefreshCookie(res, refreshToken, this.config.refreshTokenExpiresDays);
    return { accessToken };
  }
}
