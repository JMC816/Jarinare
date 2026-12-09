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
  | "board:manage"
  | "reservation:read"
  | "reservation:manage"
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
  "board:manage",
  "reservation:read",
  "reservation:manage",
  "notification:send",
  "scheduler:read",
  "scheduler:run",
];
