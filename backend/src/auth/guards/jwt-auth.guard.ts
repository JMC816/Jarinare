import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Reflector } from "@nestjs/core";
import { Request } from "express";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator";
import { AuthUser, UserRole } from "../interfaces/auth-user.interface";
import { PrismaService } from "../../prisma/prisma.service";
import { AppException } from "../../common/errors/app.exception";
import { checkSuspension } from "../helpers/check-suspension";
import { toSessionId } from "../auth.service";
import { AuditService } from "../../audit/audit.service";

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser }>();

    const token = this.extractToken(request);
    if (!token) throw new UnauthorizedException("인증 토큰이 없습니다.");

    try {
      const payload = await this.jwtService.verifyAsync<{
        sub: number;
        email: string;
        role: string;
        adminRoleCode?: string;
        sid?: string;
      }>(token);
      const knownRoles: UserRole[] = [
        "user", "cs", "marketer", "operator", "super_admin",
      ];
      const role: UserRole = knownRoles.includes(payload.role as UserRole)
        ? (payload.role as UserRole)
        : "user";

      const dbUser = await this.prisma.user.findUnique({
        where: { idx: BigInt(payload.sub) },
        select: { status: true, suspendedUntil: true, suspendReason: true, refreshToken: true },
      });
      // 세션 무효화 확인 — 강제 로그아웃·로그아웃으로 리프레시 토큰이 바뀌면 거부 (sid 도입 전에 발급된 토큰은 제외)
      if (
        payload.sid &&
        (!dbUser?.refreshToken || toSessionId(dbUser.refreshToken) !== payload.sid)
      ) {
        throw new UnauthorizedException("세션이 만료되었습니다.");
      }
      if (dbUser) {
        await checkSuspension(
          {
            idx: BigInt(payload.sub),
            status: dbUser.status,
            suspendedUntil: dbUser.suspendedUntil,
            suspendReason: dbUser.suspendReason,
          },
          this.prisma,
          this.audit,
        );
      }

      request.user = {
        idx: payload.sub,
        email: payload.email,
        role,
        adminRoleCode: payload.adminRoleCode,
      };
      return true;
    } catch (e) {
      if (e instanceof AppException) throw e;
      throw new UnauthorizedException("유효하지 않거나 만료된 토큰입니다.");
    }
  }

  private extractToken(request: Request): string | undefined {
    const authHeader = request.headers.authorization;
    if (authHeader) {
      const [type, token] = authHeader.split(" ");
      return type === "Bearer" ? token : undefined;
    }
    // SSE는 EventSource가 커스텀 헤더를 지원하지 않으므로 쿼리 파라미터로 fallback
    const queryToken = (request.query as Record<string, string>)?.token;
    return typeof queryToken === "string" ? queryToken : undefined;
  }
}
