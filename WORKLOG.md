# WORKLOG

## 2026-12-07 — 권한 관리 페이지 대규모 개선

### 역할별 메뉴 순서 커스터마이징 (DnD + per-role order)

- `admin_roles` 테이블에 `menuOrder JSON?` 컬럼 추가 (Prisma schema + db push)
- `UpdateRoleDto`에 `menuOrder?: number[]` 추가
- `AdminRolesService.updateRole`: `menuOrder` 저장 처리
- `AdminMenusService`: `applyMenuOrder` 헬퍼 추가 → `getMyMenus`, `getMenusForRole` 모두 역할별 순서 적용
- 프론트 `localMenus` 상태로 DnD 순서 관리, 저장 시 변경된 경우에만 `menuOrder` 전송
- 사이드바(`getMyMenus`)도 저장된 순서를 반영하여 렌더링

### DnD + 체크박스 간섭 수정

- dnd-kit `PointerSensor` 가 행 전체에 `listeners` 적용될 때 `pointerdown.preventDefault()` 가 클릭 이벤트를 차단하는 문제
- 체크박스 래퍼 div 및 아코디언 항목에 `onPointerDown={e => e.stopPropagation()}` 추가로 해결

### SUPER_ADMIN 편집 제한 해제

- 프론트: `handleSave` 조기 반환 / 저장 버튼 / 체크박스 `disabled` 에서 `isSuper` 조건 제거
- 백엔드: `updateRole`의 `SUPER_ADMIN` 수정 불가 예외 제거
- 단, `admin-roles` 메뉴 체크박스는 모든 역할에서 고정 유지

### 저장 결과 알림 — 인라인 텍스트 → 애니메이션 모달

- `saveMsg: string` 상태 → `saveResult: { ok: boolean; msg: string } | null` 로 변경
- `SaveResultModal` 컴포넌트 추가: `animate-bounce-in` 아이콘 + `animate-fade-up` 텍스트 (SeatChangeModal과 동일 패턴)
- 성공: 파란 원 + 체크마크 / 실패: 빨간 원 + X 아이콘

### 메뉴 추가 모달 UI 개선

- 메뉴명 + 경로: 세로 나열 → `flex gap-3` 수평 배치
- 아이콘 입력: SVG 문자열 직접 입력 → `lucide-react` 기반 아이콘 선택기(`IconPicker`)로 교체
  - 검색창과 아이콘 그리드 별도 분리 UI
  - 8열 그리드, 검색 필터링, 선택 항목 하이라이트
  - `src/shared/constants/adminIcons.tsx` — 55개 curated 아이콘 맵 공유 파일 생성
- `AdminLayout` 아이콘 렌더링: lucide 이름 문자열 처리 추가 (기존 SVG 문자열 하위 호환 유지)

### 기타

- 회원(`users`) 메뉴 n/n 서브퍼미션 카운터 메뉴명 오른쪽에 표시
- 비활성화 버튼 SUPER_ADMIN 계정에도 활성화 (자기 자신 제외)
