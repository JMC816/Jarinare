import { Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { createHash, randomBytes } from "crypto";
import { AppConfigService } from "../config/app-config.service";
import { PrismaService } from "../prisma/prisma.service";
import { User } from "../generated/prisma/client";
import { checkSuspension } from "./helpers/check-suspension";

/** 리프레시 토큰을 액세스 토큰에 담을 세션 식별자(sid)로 변환 — 원문 노출 방지용 해시 */
export function toSessionId(refreshToken: string): string {
  return createHash("sha256").update(refreshToken).digest("hex").slice(0, 32);
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly config: AppConfigService,
  ) {}

  generateAccessToken(
    user: Pick<User, "idx" | "email" | "role">,
    adminRoleCode?: string | null,
    sid?: string,
  ): string {
    return this.jwtService.sign({
      sub: Number(user.idx),
      email: user.email,
      role: user.role,
      ...(adminRoleCode ? { adminRoleCode } : {}),
      ...(sid ? { sid } : {}),
    });
  }

  /** 로그인 토큰 발급 — 정지 중이면 403 ACCOUNT_SUSPENDED (소셜 로그인용, 일반 로그인과 같은 검사) */
  async issueLoginTokens(
    user: Pick<User, "idx" | "email" | "role" | "adminRoleId" | "suspendedUntil" | "suspendReason">,
  ): Promise<TokenPair> {
    await checkSuspension(user, this.prisma);
    return this.generateTokenPair(user);
  }

  async generateTokenPair(
    user: Pick<User, "idx" | "email" | "role" | "adminRoleId">,
  ): Promise<TokenPair> {
    let adminRoleCode: string | null = null;
    if (user.adminRoleId) {
      const role = await this.prisma.adminRole.findUnique({
        where: { id: user.adminRoleId },
        select: { code: true },
      });
      adminRoleCode = role?.code ?? null;
    }
    // 리프레시 토큰과 묶인 액세스 토큰 발급 — 리프레시 토큰이 무효화되면 액세스 토큰도 즉시 무효
    const refreshToken = await this.createRefreshToken(user.idx);
    const accessToken = this.generateAccessToken(user, adminRoleCode, toSessionId(refreshToken));
    return { accessToken, refreshToken };
  }

  private async createRefreshToken(userIdx: bigint): Promise<string> {
    const token = randomBytes(64).toString("hex");
    const expiresAt = new Date();
    expiresAt.setDate(
      expiresAt.getDate() + this.config.refreshTokenExpiresDays,
    );

    await this.prisma.user.update({
      where: { idx: userIdx },
      data: { refreshToken: token, refreshTokenExpiresAt: expiresAt, lastLoginAt: new Date() },
    });

    return token;
  }

  async rotateRefreshToken(oldToken: string): Promise<TokenPair> {
    const user = await this.prisma.user.findUnique({
      where: { refreshToken: oldToken },
    });

    if (
      !user ||
      !user.refreshTokenExpiresAt ||
      user.refreshTokenExpiresAt < new Date()
    ) {
      if (user) {
        await this.prisma.user.update({
          where: { idx: user.idx },
          data: { refreshToken: null, refreshTokenExpiresAt: null },
        });
      }
      throw new UnauthorizedException("리프레시 토큰이 만료되었습니다.");
    }

    await checkSuspension(user, this.prisma);

    return this.generateTokenPair(user);
  }

  async revokeRefreshToken(token: string): Promise<void> {
    await this.prisma.user.updateMany({
      where: { refreshToken: token },
      data: { refreshToken: null, refreshTokenExpiresAt: null },
    });
  }
}
