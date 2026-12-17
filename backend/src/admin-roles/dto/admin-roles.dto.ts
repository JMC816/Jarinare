import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsArray, IsBoolean, IsEmail, IsInt, IsOptional, IsString, MinLength, ValidateBy } from "class-validator";
import { Type } from "class-transformer";
import { isAssignablePermission } from "../../auth/permission.types";

/** 고정 권한(PERMISSIONS) 또는 메뉴 전용 권한(menu:<id>) */
const IsAssignablePermission = () =>
  ValidateBy(
    { name: "isAssignablePermission", validator: { validate: isAssignablePermission } },
    { each: true, message: "등록되지 않은 권한입니다." },
  );

export class CreateRoleDto {
  @ApiProperty({ example: "CS" })
  @IsString()
  @MinLength(1)
  code!: string;

  @ApiProperty({ example: "고객센터" })
  @IsString()
  @MinLength(1)
  name!: string;

  @ApiProperty({ example: ["user:read", "report:read"] })
  @IsArray()
  @IsAssignablePermission()
  permissions!: string[];
}

export class UpdateRoleDto {
  @ApiPropertyOptional({ example: "고객센터 운영" })
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @ApiPropertyOptional({ example: ["user:read", "report:read", "report:resolve"] })
  @IsOptional()
  @IsArray()
  @IsAssignablePermission()
  permissions?: string[];

  @ApiPropertyOptional({ example: [1, 3, 2, 5], description: "최상위 메뉴 ID 순서 배열 (역할별)" })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Type(() => Number)
  menuOrder?: number[];
}

export class AssignAdminDto {
  @ApiProperty({ example: 5, description: "일반 유저 idx" })
  @Type(() => Number)
  @IsInt()
  userIdx!: number;

  @ApiProperty({ example: 1, description: "부여할 adminRole id" })
  @Type(() => Number)
  @IsInt()
  roleId!: number;
}

export class CreateAdminAccountDto {
  @ApiProperty({ example: "admin@example.com" })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: "홍길동" })
  @IsString()
  @MinLength(1)
  name!: string;

  @ApiProperty({ example: 2, description: "부여할 adminRole id" })
  @Type(() => Number)
  @IsInt()
  roleId!: number;
}

export class UpdateAdminRoleDto {
  @ApiProperty({ example: 2, description: "변경할 adminRole id" })
  @Type(() => Number)
  @IsInt()
  roleId!: number;
}

export class SetAdminStatusDto {
  @ApiProperty({ example: true, description: "true = 활성화, false = 비활성화" })
  @IsBoolean()
  active!: boolean;
}
