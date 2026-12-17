-- 메뉴 추가로 만들어 조회 권한이 비어 있던 메뉴에 전용 권한(menu:<id>) 부여
-- 권한 관리 메뉴는 admin:manage(managePermission)로 판단하므로 제외
UPDATE `admin_menus`
SET `readPermission` = CONCAT('menu:', `id`)
WHERE `readPermission` IS NULL AND `code` <> 'admin-roles';
