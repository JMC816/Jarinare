// @role: entities/dto
import { applyDecorators } from "@nestjs/common";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";
import { Transform, Type } from "class-transformer";

const USER_SEARCH_FIELDS = ["all", "email", "name", "idx"] as const;
const USER_SORT_ORDERS = ["createdAt_desc", "createdAt_asc"] as const;

export class AdminUserListQueryDto {
  @ApiPropertyOptional({ description: "검색어 (검색 대상은 field 로 지정)" })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({
    enum: USER_SEARCH_FIELDS,
    default: "all",
    description: "검색 대상 (email·name: 부분 일치, idx: 정확히 일치)",
  })
  @IsOptional()
  @IsIn(USER_SEARCH_FIELDS)
  field?: (typeof USER_SEARCH_FIELDS)[number];

  @ApiPropertyOptional({ enum: USER_SORT_ORDERS, default: "createdAt_desc" })
  @IsOptional()
  @IsIn(USER_SORT_ORDERS)
  sort?: (typeof USER_SORT_ORDERS)[number];

  @ApiPropertyOptional({ enum: ["active", "suspended", "withdrawn"] })
  @IsOptional()
  @IsIn(["active", "suspended", "withdrawn"])
  status?: string;

  @ApiPropertyOptional({ enum: ["email", "kakao", "google", "github"] })
  @IsOptional()
  @IsIn(["email", "kakao", "google", "github"])
  provider?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}

// 한 번에 지급·차감할 수 있는 최대 포인트
const MAX_POINT_ADJUST = 1_000_000;
// 사유를 저장하는 컬럼(VARCHAR(255)) 길이
const MAX_REASON_LENGTH = 255;

/** 사유 공통 검증 — 앞뒤 공백을 제거한 뒤 길이 확인 */
const IsReason = () =>
  applyDecorators(
    Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value)),
    IsString(),
    MinLength(1, { message: "사유를 입력해 주세요." }),
    MaxLength(MAX_REASON_LENGTH, { message: `사유는 ${MAX_REASON_LENGTH}자까지 입력할 수 있습니다.` }),
  );

export class SuspendUserDto {
  @ApiProperty({ example: "2026-12-31T23:59:59.000Z", description: "정지 종료 일시 (ISO 8601)" })
  @IsISO8601()
  until!: string;

  @ApiProperty({ example: "불건전 게시글 작성", maxLength: MAX_REASON_LENGTH })
  @IsReason()
  reason!: string;
}

export class AdjustPointDto {
  @ApiProperty({
    example: 1000,
    description: "양수=지급, 음수=차감",
    minimum: -MAX_POINT_ADJUST,
    maximum: MAX_POINT_ADJUST,
  })
  @IsInt({ message: "포인트는 정수로 입력해 주세요." })
  @Min(-MAX_POINT_ADJUST, { message: "한 번에 1,000,000P까지 차감할 수 있습니다." })
  @Max(MAX_POINT_ADJUST, { message: "한 번에 1,000,000P까지 지급할 수 있습니다." })
  amount!: number;

  @ApiProperty({ example: "이벤트 보상", maxLength: MAX_REASON_LENGTH })
  @IsReason()
  reason!: string;
}

export class UpdateMembershipDto {
  @ApiPropertyOptional({ description: "멤버십 등급 ID. null 이면 등급 해제.", nullable: true })
  @IsOptional()
  @IsInt()
  membershipTierId!: number | null;
}

export class AdminUserHistoryQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}
