-- 게시판·콘텐츠, 알림 발송 메뉴 readPermission 추가
-- readPermission 이 NULL 이면 체크박스로 보임 여부를 제어할 수 없어 신규 권한 분리
UPDATE admin_menus SET readPermission = 'board:read'         WHERE code = 'board';
UPDATE admin_menus SET readPermission = 'notification:read'  WHERE code = 'notifications';

-- board:read — 현재 board:manage 를 가진 역할에 추가
UPDATE admin_roles
SET permissions = JSON_ARRAY_APPEND(permissions, '$', 'board:read')
WHERE JSON_SEARCH(permissions, 'one', 'board:manage') IS NOT NULL
  AND JSON_SEARCH(permissions, 'one', 'board:read')   IS NULL;

-- notification:read — 현재 notification:send 를 가진 역할에 추가
UPDATE admin_roles
SET permissions = JSON_ARRAY_APPEND(permissions, '$', 'notification:read')
WHERE JSON_SEARCH(permissions, 'one', 'notification:send') IS NOT NULL
  AND JSON_SEARCH(permissions, 'one', 'notification:read') IS NULL;
