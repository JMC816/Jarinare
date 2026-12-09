-- 활동 로그 메뉴 readPermission: admin:manage → audit:read
-- admin:manage 를 readPermission 으로 쓰면 활동 로그 체크 시 역할 관리 권한까지 부여되는 버그 수정
UPDATE admin_menus
SET readPermission = 'audit:read'
WHERE code = 'audit';

-- SUPER_ADMIN 에 audit:read 추가 (admin:manage 로 접근하던 것을 명시적으로 분리)
UPDATE admin_roles
SET permissions = JSON_ARRAY_APPEND(permissions, '$', 'audit:read')
WHERE code = 'SUPER_ADMIN'
  AND JSON_SEARCH(permissions, 'one', 'audit:read') IS NULL;
