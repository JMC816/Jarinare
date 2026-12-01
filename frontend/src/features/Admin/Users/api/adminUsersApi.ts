/**
 * @role: features/api — 어드민 회원 API
 * @rule: 외부 데이터 호출만 담당
 */
import { backendClient } from '@/shared/api/backendClient';
import type {
  AdminAuditLogListResponse,
  AdminPagedResponse,
  AdminUserBoardItem,
  AdminUserPointItem,
  AdminUserReportItem,
  AdminUserReservationItem,
  AdminUserDetail,
  AdminUserFullField,
  AdminUserListResponse,
  AdminUserSearchParams,
} from '../types/userAdminType';

interface AdminUserListQuery {
  q?: string;
  field: AdminUserSearchParams['field'];
  sort: AdminUserSearchParams['sort'];
  status: AdminUserSearchParams['status'];
  provider: AdminUserSearchParams['provider'];
  page: number;
}

export async function fetchAdminUserList(
  params: AdminUserListQuery,
): Promise<AdminUserListResponse> {
  const { status, provider, page, q, field, sort } = params;
  const res = await backendClient.get<AdminUserListResponse>('/api/admin/users', {
    params: {
      ...(q ? { q } : {}),
      ...(field !== 'all' ? { field } : {}),
      ...(sort !== 'createdAt_desc' ? { sort } : {}),
      ...(status !== 'all' ? { status } : {}),
      ...(provider !== 'all' ? { provider } : {}),
      page,
    },
  });
  return res.data;
}

export async function fetchAdminUser(idx: string): Promise<AdminUserDetail> {
  const res = await backendClient.get<AdminUserDetail>(`/api/admin/users/${idx}`);
  return res.data;
}

// 요청한 항목의 원문만 반환 — 호출할 때마다 감사 로그 기록
export async function fetchAdminUserFullField(
  idx: string,
  field: AdminUserFullField,
): Promise<string> {
  const res = await backendClient.get<AdminUserDetail>(`/api/admin/users/${idx}`, {
    params: { full: '1', field },
  });
  return res.data[field];
}

export async function suspendUser(idx: string, until: string, reason: string): Promise<void> {
  await backendClient.post(`/api/admin/users/${idx}/suspend`, { until, reason });
}

export async function unsuspendUser(idx: string): Promise<void> {
  await backendClient.post(`/api/admin/users/${idx}/unsuspend`);
}

export async function forceLogoutUser(idx: string): Promise<void> {
  await backendClient.post(`/api/admin/users/${idx}/force-logout`);
}

export async function adjustUserPoints(idx: string, amount: number, reason: string): Promise<void> {
  await backendClient.post(`/api/admin/users/${idx}/points`, { amount, reason });
}

export async function fetchUserAuditLogs(
  idx: string,
  page: number,
  limit: number,
): Promise<AdminAuditLogListResponse> {
  const res = await backendClient.get<AdminAuditLogListResponse>('/api/admin/audit-logs', {
    params: { targetType: 'user', targetId: idx, page, limit },
  });
  return res.data;
}

export async function fetchUserReservations(
  idx: string,
  page: number,
): Promise<AdminPagedResponse<AdminUserReservationItem>> {
  const res = await backendClient.get<AdminPagedResponse<AdminUserReservationItem>>(
    '/api/admin/reservations',
    { params: { userIdx: idx, page } },
  );
  return res.data;
}

export async function fetchUserBoards(
  idx: string,
  page: number,
): Promise<AdminPagedResponse<AdminUserBoardItem>> {
  const res = await backendClient.get<AdminPagedResponse<AdminUserBoardItem>>(
    '/api/admin/boards',
    { params: { authorIdx: idx, page } },
  );
  return res.data;
}

export async function fetchUserPoints(
  idx: string,
  page: number,
): Promise<AdminPagedResponse<AdminUserPointItem>> {
  const res = await backendClient.get<AdminPagedResponse<AdminUserPointItem>>(
    `/api/admin/users/${idx}/points`,
    { params: { page } },
  );
  return res.data;
}

export async function fetchUserReports(
  idx: string,
  page: number,
): Promise<AdminPagedResponse<AdminUserReportItem>> {
  const res = await backendClient.get<AdminPagedResponse<AdminUserReportItem>>(
    '/api/admin/reports',
    { params: { targetUserIdx: idx, page } },
  );
  return res.data;
}
