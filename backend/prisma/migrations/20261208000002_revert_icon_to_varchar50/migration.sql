-- admin_menus.icon: TEXT → VARCHAR(50) 복원
-- 아이콘 선택기가 lucide 이름만 저장하므로 VARCHAR(50)으로 충분
-- 이전에 SVG HTML로 저장된 값(< 시작)은 lucide 이름이 아니므로 NULL로 정리
UPDATE `admin_menus`
  SET `icon` = NULL
  WHERE `icon` IS NOT NULL AND `icon` LIKE '<%';

ALTER TABLE `admin_menus`
  MODIFY COLUMN `icon` VARCHAR(50) NULL;
