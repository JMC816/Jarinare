import { backendClient } from '@/shared/api/backendClient';

export type ReportTargetType = 'board' | 'comment' | 'review' | 'user';
export type ReportReasonCode = 'spam' | 'abuse' | 'obscene' | 'etc';

export interface CreateReportDto {
  targetType: ReportTargetType;
  targetId: number;
  reasonCode: ReportReasonCode;
  detail?: string;
}

export const createReportApi = async (dto: CreateReportDto): Promise<void> => {
  await backendClient.post('/api/reports', dto);
};
