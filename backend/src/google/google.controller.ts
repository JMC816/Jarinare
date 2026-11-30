import { Body, Controller, HttpCode, HttpStatus, Post, Res } from "@nestjs/common";
import type { Response } from "express";
import { Public } from "../auth/decorators/public.decorator";
import { setRefreshCookie } from "../auth/helpers/refresh-cookie";
import { AppConfigService } from "../config/app-config.service";
import { GoogleLoginDto } from "./dto/google-login.dto";
import { GoogleLoginResponseDto } from "./dto/google-response.dto";
import { GoogleService } from "./google.service";

@Controller("oauth/google")
export class GoogleController {
  constructor(
    private readonly googleService: GoogleService,
    private readonly config: AppConfigService,
  ) {}

  @Public()
  @Post("login")
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: GoogleLoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<GoogleLoginResponseDto> {
    const { accessToken, refreshToken } = await this.googleService.login(dto);
    setRefreshCookie(res, refreshToken, this.config.refreshTokenExpiresDays);
    return { accessToken };
  }
}
