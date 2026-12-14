import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsBoolean, IsInt, IsOptional, IsString, Min, MinLength, ValidateIf } from "class-validator";

export class CreateMenuDto {
  @ApiProperty({ example: "통계" })
  @IsString()
  @MinLength(1)
  name!: string;

  @ApiProperty({ example: "/admin/stats" })
  @IsString()
  @MinLength(1)
  path!: string;

  @ApiPropertyOptional({ example: "BarChart" })
  @IsOptional()
  @IsString()
  icon?: string;

  @ApiPropertyOptional({ example: 2, description: "상위 메뉴 id, null이면 최상위" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  parentId?: number | null;

  @ApiPropertyOptional({ example: "stats:read" })
  @IsOptional()
  @IsString()
  readPermission?: string;

  @ApiPropertyOptional({ example: "stats:manage" })
  @IsOptional()
  @IsString()
  managePermission?: string;
}

export class UpdateMenuDto {
  @ApiPropertyOptional({ example: "대시보드" })
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @ApiPropertyOptional({ example: "/admin/dashboard" })
  @IsOptional()
  @IsString()
  @MinLength(1)
  path?: string;

  @ApiPropertyOptional({ example: "LayoutDashboard", nullable: true })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  icon?: string | null;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ example: 2, description: "상위 메뉴 id, null이면 최상위로 이동" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  parentId?: number | null;

  @ApiPropertyOptional({ example: "stats:read" })
  @IsOptional()
  @IsString()
  readPermission?: string;

  @ApiPropertyOptional({ example: "stats:manage" })
  @IsOptional()
  @IsString()
  managePermission?: string;
}
