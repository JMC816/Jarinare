-- 포인트 지급·차감 하위 메뉴 제거
-- users 메뉴의 자식으로 추가됐던 point:adjust(또는 users:point) 연결 메뉴 삭제
DELETE FROM `admin_menus`
WHERE `parentId` = (SELECT `id` FROM (SELECT `id` FROM `admin_menus` WHERE `code` = 'users') AS _u)
  AND (
    `managePermission` IN ('point:adjust', 'users:point')
    OR `readPermission`  IN ('point:adjust', 'users:point')
  );
