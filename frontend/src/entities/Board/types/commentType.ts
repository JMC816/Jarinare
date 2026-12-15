/**
 * @role: entities — 댓글 도메인 타입 정의
 * @rule: 타입 정의만 담당
 */
export interface Comment {
  id: number;
  author: string;
  content: string;
  createdAt: string;
  parentId: number | null;
  liked: number;
  /** 신고 처리로 숨김된 댓글 — content 는 비어 있음 */
  isHidden?: boolean;
}
