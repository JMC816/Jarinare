import { Body, Controller, HttpCode, HttpStatus, Post, Res } from "@nestjs/common";
import type { Response } from "express";
import { Public } from "../auth/decorators/public.decorator";
import { setRefreshCookie } from "../auth/helpers/refresh-cookie";
import { AppConfigService } from "../config/app-config.service";
import { GithubLoginDto } from "./dto/github-login.dto";
import { GithubLoginResponseDto } from "./dto/github-response.dto";
import { GithubService } from "./github.service";

@Controller("oauth/github")
export class GithubController {
  constructor(
    private readonly githubService: GithubService,
    private readonly config: AppConfigService,
  ) {}

  @Public()
  @Post("login")
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: GithubLoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<GithubLoginResponseDto> {
    const { accessToken, refreshToken } = await this.githubService.login(dto);
    setRefreshCookie(res, refreshToken, this.config.refreshTokenExpiresDays);
    return { accessToken };
  }
}
