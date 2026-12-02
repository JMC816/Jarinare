import { backendClient } from '@/shared/api/backendClient';

export interface AuditLogItem {
  id: string;
  actorIdx: number;
  action: string;
  targetType: string;
  targetId: string;
  reason: string | null;
  ip: string | null;
  createdAt: string;
}

export interface AuditLogDetail extends AuditLogItem {
  before: unknown;
  after: unknown;
}

export interface AuditLogListResponse {
  items: AuditLogItem[];
  total: number;
  page: number;
  totalPages: number;
}

export const listAuditLogsApi = async (params: {
  actor?: number;
  action?: string;
  targetType?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}): Promise<AuditLogListResponse> => {
  const { data } = await backendClient.get<AuditLogListResponse>('/api/admin/audit-logs', { params });
  return data;
};

export const getAuditLogApi = async (id: string): Promise<AuditLogDetail> => {
  const { data } = await backendClient.get<AuditLogDetail>(`/api/admin/audit-logs/${id}`);
  return data;
};
