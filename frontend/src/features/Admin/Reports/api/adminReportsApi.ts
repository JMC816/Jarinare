import { backendClient } from '@/shared/api/backendClient';

export type ReportTargetType = 'board' | 'comment' | 'review' | 'user';
export type ReportReasonCode = 'spam' | 'abuse' | 'obscene' | 'etc';
export type ReportStatus = 'RECEIVED' | 'REVIEWING' | 'RESOLVED' | 'REJECTED';

export interface Report {
  id: string;
  reporterIdx: string;
  targetType: ReportTargetType;
  targetId: string;
  reasonCode: ReportReasonCode;
  detail: string | null;
  status: ReportStatus;
  action: string | null;
  handlerIdx: string | null;
  handlerMemo: string | null;
  handledAt: string | null;
  createdAt: string;
}

export interface ReportListResponse {
  data: Report[];
  total: number;
  page: number;
  totalPages: number;
}

export const listReportsApi = async (params?: {
  status?: string;
  page?: number;
}): Promise<ReportListResponse> => {
  const { data } = await backendClient.get<ReportListResponse>('/api/admin/reports', { params });
  return data;
};
