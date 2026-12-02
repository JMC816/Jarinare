-- 역할 권한 재정의
-- 규칙: "관리"는 조회 권한을 포함. CS의 report:resolve 제거, membership:read / discount:read 신규 추가.

UPDATE `admin_roles`
SET `permissions` = JSON_ARRAY(
  'dashboard:read',
  'user:read', 'user:suspend',
  'point:adjust',
  'admin:manage',
  'report:read', 'report:resolve',
  'membership:read', 'membership:manage',
  'discount:read',   'discount:manage',
  'board:manage',
  'reservation:read', 'reservation:manage',
  'notification:send',
  'scheduler:read', 'scheduler:run'
), `updatedAt` = NOW()
WHERE `code` = 'SUPER_ADMIN';

UPDATE `admin_roles`
SET `permissions` = JSON_ARRAY(
  'dashboard:read',
  'user:read', 'user:suspend',
  'report:read', 'report:resolve',
  'board:manage',
  'reservation:read', 'reservation:manage',
  'membership:read',
  'discount:read',
  'scheduler:read', 'scheduler:run'
), `updatedAt` = NOW()
WHERE `code` = 'OPERATOR';

UPDATE `admin_roles`
SET `permissions` = JSON_ARRAY(
  'dashboard:read',
  'user:read',
  'report:read',
  'reservation:read',
  'membership:read'
), `updatedAt` = NOW()
WHERE `code` = 'CS';

UPDATE `admin_roles`
SET `permissions` = JSON_ARRAY(
  'dashboard:read',
  'membership:read', 'membership:manage',
  'discount:read',   'discount:manage',
  'board:manage',
  'notification:send'
), `updatedAt` = NOW()
WHERE `code` = 'MARKETER';
