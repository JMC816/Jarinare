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
  const { data } = await backendClient.get<ReportListResponse>(
    '/api/admin/reports',
    { params },
  );
  return data;
};

// ── 대상(게시글·댓글) 단위 신고 관리 ─────────────────────────────────────────

/** post: 게시글·후기, comment: 댓글 */
export type ReportTargetKind = 'post' | 'comment';
export type ReportPeriod = 'today' | 'week' | 'month';
export type ReportedTargetStatus = 'pending' | 'hidden' | 'resolved';
export type ReportedTargetStatusFilter = 'pending' | 'resolved' | 'all';
/** report: 신고 많은 순, latest: 최신 신고 순, waiting: 오래 기다린 순 */
export type ReportedTargetSort = 'report' | 'latest' | 'waiting';

export interface ReasonCount {
  code: ReportReasonCode;
  count: number;
}

export interface ReportStats {
  kind: ReportTargetKind;
  period: ReportPeriod;
  from: string;
  pendingTargets: number;
  receivedReports: number;
  receivedTargets: number;
  handledTargets: number;
  hiddenTargets: number;
  rejectedTargets: number;
  /** 기간 시작부터 오늘까지 일수 (오늘 포함) */
  elapsedDays: number;
  /** 하루 평균 처리 수 (소수 첫째 자리) */
  avgHandledPerDay: number;
  reasons: ReasonCount[];
}

export interface ReportedTargetSummary {
  targetId: string;
  kind: ReportTargetKind;
  /** 게시글은 제목, 댓글은 내용 */
  title: string | null;
  boardId: string | null;
  boardTitle: string | null;
  boardType: string | null;
  isDeleted: boolean;
  status: ReportedTargetStatus;
  reportCount: number;
  latestReportAt: string;
  reasons: ReasonCount[];
}

export interface ReportedTargetListResponse {
  data: ReportedTargetSummary[];
  total: number;
  page: number;
  totalPages: number;
}

export interface ReportedTargetListParams {
  status?: ReportedTargetStatusFilter;
  reasonCode?: ReportReasonCode;
  q?: string;
  sort?: ReportedTargetSort;
  page?: number;
  limit?: number;
}

export interface ReportedTargetReport {
  id: string;
  reporterIdx: string;
  reporterName: string;
  reasonCode: ReportReasonCode;
  detail: string | null;
  status: ReportStatus;
  action: string | null;
  createdAt: string;
  handledAt: string | null;
}

export interface ReportHandling {
  status: 'RESOLVED' | 'REJECTED';
  /** 'hide' 면 숨김 처리 */
  action: string | null;
  memo: string | null;
  handlerIdx: string | null;
  handlerName: string | null;
  handledAt: string;
  /** 이 처리로 함께 닫힌 신고 수 */
  count: number;
}

export interface ReportedTargetDetail {
  targetId: string;
  kind: ReportTargetKind;
  isDeleted: boolean;
  post: {
    title: string;
    boardType: string;
    content: string;
    imageUrl: string | null;
    viewCount: number;
    commentCount: number;
    isHidden: boolean;
    createdAt: string;
  } | null;
  comment: {
    content: string;
    isReply: boolean;
    likeCount: number;
    isHidden: boolean;
    createdAt: string;
    board: { id: string; title: string; type: string; isHidden: boolean };
  } | null;
  author: {
    idx: string;
    name: string;
    reportCount: number;
    suspendCount: number;
    /** 현재 정지 중이면 종료일시·사유 */
    suspension: { until: string; reason: string | null } | null;
  } | null;
  status: ReportedTargetStatus;
  reportCount: number;
  pendingCount: number;
  /** 마지막 처리 — 처리 이력이 없으면 null */
  lastHandling: ReportHandling | null;
  /** 숨김 해제 가능 — 신고 처리로 숨겼고 미처리 신고가 없을 때 (게시판 관리로만 숨긴 글은 false) */
  canUnhide: boolean;
  reasons: ReasonCount[];
  reports: {
    data: ReportedTargetReport[];
    total: number;
    page: number;
    totalPages: number;
  };
}

const targetPath = (kind: ReportTargetKind) =>
  `/api/admin/reports/${kind === 'post' ? 'posts' : 'comments'}`;

export const getReportStatsApi = async (
  kind: ReportTargetKind,
  period: ReportPeriod,
): Promise<ReportStats> => {
  const { data } = await backendClient.get<ReportStats>(
    '/api/admin/reports/stats',
    { params: { kind, period } },
  );
  return data;
};

export const listReportedTargetsApi = async (
  kind: ReportTargetKind,
  params: ReportedTargetListParams,
): Promise<ReportedTargetListResponse> => {
  const { data } = await backendClient.get<ReportedTargetListResponse>(
    targetPath(kind),
    { params },
  );
  return data;
};

export const getReportedTargetApi = async (
  kind: ReportTargetKind,
  targetId: string,
  params: { page?: number; limit?: number },
): Promise<ReportedTargetDetail> => {
  const { data } = await backendClient.get<ReportedTargetDetail>(
    `${targetPath(kind)}/${targetId}`,
    { params },
  );
  return data;
};

/** 백엔드 ResolvePostReportsDto.memo @MaxLength(500) 과 동일 */
export const MAX_MEMO_LENGTH = 500;
/** 작성자도 정지하면 메모가 정지 사유가 된다 — users.suspend_reason VARCHAR(255) */
export const MAX_SUSPEND_MEMO_LENGTH = 255;

export type ReportDecision = 'hide' | 'reject' | 'unhide' | 'reopen';

/**
 * 대상 단위 처리 — 메모 필수
 *  - hide: 숨김 (suspendUntil 을 주면 작성자도 정지)
 *  - reject: 반려
 *  - unhide: 마지막 숨김을 반려로 번복하고 다시 노출
 *  - reopen: 마지막 처리를 취소해 미처리로 되돌림
 */
export const resolveReportedTargetApi = async (
  kind: ReportTargetKind,
  targetId: string,
  decision: ReportDecision,
  memo: string,
  suspendUntil?: string,
): Promise<void> => {
  await backendClient.post(`${targetPath(kind)}/${targetId}/${decision}`, {
    memo,
    ...(decision === 'hide' && suspendUntil ? { suspendUntil } : {}),
  });
};
