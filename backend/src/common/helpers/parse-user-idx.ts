import { HttpStatus } from "@nestjs/common";
import { AppException } from "../errors/app.exception";
import { ErrorCode } from "../errors/error-code";

// users.idx 컬럼(signed BIGINT) 최댓값 — 넘는 값으로 조회하면 오류가 남
const MAX_USER_IDX = 9223372036854775807n;

/** 문자열을 회원 idx 로 변환 (십진수 숫자가 아니거나 범위를 넘으면 null) */
export function parseUserIdx(value: string): bigint | null {
  // BigInt() 는 "-1"·"0x10"·공백도 변환하므로 숫자인지 먼저 확인
  if (!/^\d+$/.test(value)) return null;
  const idx = BigInt(value);
  return idx <= MAX_USER_IDX ? idx : null;
}

/** 경로의 :idx 를 회원 idx 로 변환 — 올바르지 않으면 400 */
export function parseUserIdxParam(value: string): bigint {
  const idx = parseUserIdx(value);
  if (idx === null) {
    throw new AppException(
      ErrorCode.VALIDATION_ERROR,
      "회원 번호가 올바르지 않습니다.",
      HttpStatus.BAD_REQUEST,
    );
  }
  return idx;
}
