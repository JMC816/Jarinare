/**
 * @role: features/types — 어드민 회원 타입 정의
 * @rule: 타입 정의만 담당
 */

export type UserStatus = 'active' | 'suspended';
export type UserProvider = 'email' | 'kakao' | 'google' | 'github';
export type UserSearchField = 'all' | 'email' | 'name' | 'idx';
export type UserSortOrder = 'createdAt_desc' | 'createdAt_asc';

export interface AdminUserListItem {
  idx: string;
  email: string;
  name: string;
  status: UserStatus;
  provider: UserProvider | null;
  suspendedUntil: string | null;
  suspendReason: string | null;
  membershipTierId: string | null;
  createdAt: string;
}

export interface AdminUserListResponse {
  data: AdminUserListItem[];
  total: number;
  page: number;
  totalPages: number;
}

export interface AdminUserDetail {
  idx: string;
  email: string;
  name: string;
  status: UserStatus;
  provider: UserProvider | null;
  suspendedUntil: string | null;
  suspendReason: string | null;
  membershipTierId: string | null;
  createdAt: string;
  point: number;
}

// 원문 보기가 가능한 개인정보 항목
export type AdminUserFullField = 'name' | 'email';

export interface AdminUserSearchParams {
  field: UserSearchField;
  query: string;
  provider: UserProvider | 'all';
  status: UserStatus | 'all';
  sort: UserSortOrder;
  page: number;
}

export interface AdminAuditLogItem {
  id: string;
  actorIdx: number;
  actorName: string | null;
  after: unknown;
  action: string;
  targetType: string;
  targetId: string;
  reason: string | null;
  createdAt: string;
}

export interface AdminAuditLogListResponse {
  items: AdminAuditLogItem[];
  total: number;
  page: number;
  totalPages: number;
}

export interface AdminUserReservationItem {
  id: string;
  orderId: string;
  carNo: number;
  seatId: string;
  price: number;
  status: 'active' | 'canceled';
  createdAt: string;
  trip: { trainNo: string; depName: string; arrName: string; arrPlandTime: string } | null;
}

export type ReservationDisplayStatus = 'reserved' | 'used' | 'canceled';

export interface AdminUserReservationRow extends AdminUserReservationItem {
  displayStatus: ReservationDisplayStatus;
}

export interface AdminUserBoardItem {
  id: string;
  type: string;
  title: string;
  isHidden: boolean;
  isPinned: boolean;
  createdAt: string;
}

export interface AdminPagedResponse<T> {
  data: T[];
  total: number;
  page: number;
  totalPages: number;
}

export interface AdminUserPointItem {
  id: string;
  amount: number;
  reason: string;
  memo: string | null; // 어드민이 입력한 지급·차감 사유
  createdAt: string;
}

export interface AdminUserReportItem {
  id: string;
  reporterIdx: string;
  targetType: 'board' | 'comment' | 'review' | 'user';
  targetId: string;
  reasonCode: string;
  detail: string | null;
  status: 'RECEIVED' | 'REVIEWING' | 'RESOLVED' | 'REJECTED';
  action: string | null;
  createdAt: string;
}
