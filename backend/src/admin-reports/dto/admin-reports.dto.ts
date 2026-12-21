import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from "class-validator";
import { Transform, Type } from "class-transformer";

/** reports.handler_memo VARCHAR(500) */
export const MAX_MEMO_LENGTH = 500;

export class ReportListQueryDto {
  @ApiPropertyOptional({ enum: ["RECEIVED", "REVIEWING", "RESOLVED", "REJECTED"] })
  @IsOptional()
  @IsIn(["RECEIVED", "REVIEWING", "RESOLVED", "REJECTED"])
  status?: string;

  @ApiPropertyOptional({ description: "피신고 회원 idx — 회원 본인 + 작성 게시글·후기·댓글에 대한 신고" })
  @IsOptional()
  @Matches(/^\d+$/)
  targetUserIdx?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  page?: number;
}

export class CreateReportDto {
  @ApiProperty({ enum: ["board", "comment", "review", "user"] })
  @IsIn(["board", "comment", "review", "user"])
  targetType!: string;

  @ApiProperty({ description: "신고 대상 ID" })
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  targetId!: number;

  @ApiProperty({ enum: ["spam", "abuse", "obscene", "etc"] })
  @IsIn(["spam", "abuse", "obscene", "etc"])
  reasonCode!: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  detail?: string;
}

// ── 게시글 단위 신고 관리 ─────────────────────────────────────────────────────

export class ReportStatsQueryDto {
  @ApiPropertyOptional({ enum: ["post", "comment"], default: "post", description: "post: 게시글·후기, comment: 댓글" })
  @IsOptional()
  @IsIn(["post", "comment"])
  kind?: "post" | "comment";

  @ApiPropertyOptional({ enum: ["today", "week", "month"], default: "today" })
  @IsOptional()
  @IsIn(["today", "week", "month"])
  period?: "today" | "week" | "month";
}

export class ReportedPostListQueryDto {
  @ApiPropertyOptional({ enum: ["pending", "resolved", "all"], default: "pending" })
  @IsOptional()
  @IsIn(["pending", "resolved", "all"])
  status?: "pending" | "resolved" | "all";

  @ApiPropertyOptional({ enum: ["spam", "abuse", "obscene", "etc"] })
  @IsOptional()
  @IsIn(["spam", "abuse", "obscene", "etc"])
  reasonCode?: string;

  @ApiPropertyOptional({ description: "게시글 제목(댓글은 내용) 또는 작성자 idx" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({
    enum: ["report", "latest", "waiting"],
    default: "report",
    description: "report: 신고 많은 순, latest: 최신 신고 순, waiting: 오래 기다린 순(가장 오래된 미처리 신고 기준)",
  })
  @IsOptional()
  @IsIn(["report", "latest", "waiting"])
  sort?: "report" | "latest" | "waiting";

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  page?: number;

  @ApiPropertyOptional({ enum: [10, 20, 50], default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsIn([10, 20, 50])
  limit?: number;
}

export class ReportedPostDetailQueryDto {
  @ApiPropertyOptional({ default: 1, description: "신고 내역 페이지" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  page?: number;

  @ApiPropertyOptional({ enum: [5, 10, 20], default: 5 })
  @IsOptional()
  @Type(() => Number)
  @IsIn([5, 10, 20])
  limit?: number;
}

/** 대상 단위 처리(숨김·반려·되돌리기) 공통 — 처리 메모 필수 */
export class ResolvePostReportsDto {
  @ApiProperty({ example: "홍보성 게시글 확인 후 숨김", maxLength: MAX_MEMO_LENGTH })
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
  @IsString({ message: "처리 메모를 입력해 주세요." })
  @MinLength(1, { message: "처리 메모를 입력해 주세요." })
  @MaxLength(MAX_MEMO_LENGTH, { message: `처리 메모는 ${MAX_MEMO_LENGTH}자까지 입력할 수 있습니다.` })
  memo!: string;
}

/** 숨김 — 작성자 정지를 함께 할 수 있다 */
export class HideTargetReportsDto extends ResolvePostReportsDto {
  @ApiPropertyOptional({
    example: "2026-12-31T23:59:59.000Z",
    description: "주면 작성자도 이 일시까지 정지 (회원 관리 정지와 동일, user:suspend 권한 필요). 정지 사유는 처리 메모",
  })
  @IsOptional()
  @IsISO8601({}, { message: "정지 종료일시 형식이 올바르지 않습니다." })
  suspendUntil?: string;
}
