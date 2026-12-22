// @role: shared/api
// @rule: 숨긴 글(POST_HIDDEN) 응답 공통 처리 — 안내 후 글에서 내보낸다. 어떤 버튼에서 받아도 같은 동작
import { isAxiosError } from 'axios';

export const POST_HIDDEN_MESSAGE = '숨겨진 게시물입니다.';

/** 서버가 숨긴 글이라고 거절한 응답인지 (좋아요·공유·즐겨찾기·읽음·댓글·신고) */
export const isPostHiddenError = (e: unknown): boolean =>
  isAxiosError(e) && e.response?.data?.code === 'POST_HIDDEN';

/** 게시글 상세 화면 경로 — 여기서는 게시판 목록으로 보내고, 그 외(목록·후기 화면)는 새로고침 */
const DETAIL_PATH =
  /^\/board\/(\d+|board\/detail|notice\/detail|event\/detail)\/?$/;

// 동시에 여러 요청이 거절돼도 안내는 한 번만
let handling = false;

export const leaveHiddenPost = () => {
  if (handling) return;
  handling = true;
  window.alert(POST_HIDDEN_MESSAGE);
  if (DETAIL_PATH.test(window.location.pathname)) {
    window.location.href = '/board';
  } else {
    // 목록·후기 화면 — 숨긴 글이 빠진 최신 목록으로 다시 불러옴
    window.location.reload();
  }
};
