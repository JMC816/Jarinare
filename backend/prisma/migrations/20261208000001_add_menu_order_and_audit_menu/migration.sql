-- 1. admin_roles: menuOrder 컬럼 추가 (db push로만 반영됐던 것 migration에 포함)
ALTER TABLE `admin_roles`
  ADD COLUMN IF NOT EXISTS `menuOrder` JSON NULL;

-- 2. admin_menus: icon 컬럼 VARCHAR(50) → TEXT (db push로만 반영됐던 것 migration에 포함)
ALTER TABLE `admin_menus`
  MODIFY COLUMN `icon` TEXT NULL;

-- 3. 활동 로그 메뉴 삽입 (없는 경우에만)
INSERT INTO `admin_menus`
  (`code`, `name`, `path`, `icon`, `sortOrder`, `isActive`, `readPermission`, `managePermission`, `createdAt`, `updatedAt`)
VALUES
  ('audit', '활동 로그', '/admin/audit', 'History', 11, TRUE, 'admin:manage', NULL, NOW(), NOW())
ON DUPLICATE KEY UPDATE `updatedAt` = `updatedAt`;
