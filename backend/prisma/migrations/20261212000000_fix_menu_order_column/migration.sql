-- menuOrder 컬럼이 없을 때만 추가 (MySQL 호환 — IF NOT EXISTS 미지원)
SET @exist := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'admin_roles'
    AND COLUMN_NAME = 'menuOrder'
);
SET @sql := IF(@exist = 0, 'ALTER TABLE `admin_roles` ADD COLUMN `menuOrder` JSON NULL', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
