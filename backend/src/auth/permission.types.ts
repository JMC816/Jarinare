export type Permission =
  | "dashboard:read"
  | "user:read"
  | "user:suspend"
  | "point:adjust"
  | "admin:manage"
  | "audit:read"
  | "report:read"
  | "report:resolve"
  | "membership:read"
  | "membership:manage"
  | "discount:read"
  | "discount:manage"
  | "board:read"
  | "board:manage"
  | "reservation:read"
  | "reservation:manage"
  | "notification:read"
  | "notification:send"
  | "scheduler:read"
  | "scheduler:run";

export const PERMISSIONS: Permission[] = [
  "dashboard:read",
  "user:read",
  "user:suspend",
  "point:adjust",
  "admin:manage",
  "audit:read",
  "report:read",
  "report:resolve",
  "membership:read",
  "membership:manage",
  "discount:read",
  "discount:manage",
  "board:read",
  "board:manage",
  "reservation:read",
  "reservation:manage",
  "notification:read",
  "notification:send",
  "scheduler:read",
  "scheduler:run",
];

/** 메뉴 추가로 만든 메뉴의 전용 조회 권한 — 사이드바 노출용 (menu:<메뉴 id>) */
export const menuPermission = (menuId: number): string => `menu:${menuId}`;
const MENU_PERMISSION_PATTERN = /^menu:\d{1,10}$/;

/** 역할에 넣을 수 있는 권한 — 고정 권한 또는 메뉴 전용 권한 */
export function isAssignablePermission(value: unknown): boolean {
  return (
    typeof value === "string" &&
    ((PERMISSIONS as string[]).includes(value) || MENU_PERMISSION_PATTERN.test(value))
  );
}
