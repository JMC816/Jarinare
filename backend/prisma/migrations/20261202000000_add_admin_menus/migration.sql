-- admin_menus 테이블 생성
CREATE TABLE `admin_menus` (
  `id`               INT           NOT NULL AUTO_INCREMENT,
  `code`             VARCHAR(50)   NOT NULL,
  `name`             VARCHAR(50)   NOT NULL,
  `path`             VARCHAR(100)  NOT NULL,
  `icon`             VARCHAR(50)   NULL,
  `parentId`         INT           NULL,
  `sortOrder`        INT           NOT NULL DEFAULT 0,
  `isActive`         BOOLEAN       NOT NULL DEFAULT TRUE,
  `readPermission`   VARCHAR(50)   NULL,
  `managePermission` VARCHAR(50)   NULL,
  `createdAt`        DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`        DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `admin_menus_code_key` (`code`),
  INDEX `admin_menus_parentId_idx` (`parentId`),
  INDEX `admin_menus_sortOrder_idx` (`sortOrder`),
  CONSTRAINT `admin_menus_parentId_fkey`
    FOREIGN KEY (`parentId`) REFERENCES `admin_menus` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 최상위 메뉴 삽입
INSERT INTO `admin_menus`
  (`code`, `name`, `path`, `icon`, `sortOrder`, `isActive`, `readPermission`, `managePermission`, `createdAt`, `updatedAt`)
VALUES
  ('dashboard',    '대시보드',      '/admin/dashboard',     'LayoutDashboard', 1,  TRUE, 'dashboard:read',   NULL,                 NOW(), NOW()),
  ('users',        '회원',          '/admin/users',         'Users',           2,  TRUE, 'user:read',        'user:suspend',       NOW(), NOW()),
  ('reports',      '신고',          '/admin/reports',       'Flag',            3,  TRUE, 'report:read',      'report:resolve',     NOW(), NOW()),
  ('reservations', '예매·좌석',     '/admin/reservations',  'Ticket',          4,  TRUE, 'reservation:read', 'reservation:manage', NOW(), NOW()),
  ('board',        '게시판·콘텐츠', '/admin/board',         'FileText',        5,  TRUE, NULL,               'board:manage',       NOW(), NOW()),
  ('membership',   '멤버십',        '/admin/membership',    'Crown',           6,  TRUE, 'membership:read',  'membership:manage',  NOW(), NOW()),
  ('discount',     '카드 할인',     '/admin/card-discount', 'CreditCard',      7,  TRUE, 'discount:read',    'discount:manage',    NOW(), NOW()),
  ('notifications','알림 발송',     '/admin/notifications', 'Bell',            8,  TRUE, NULL,               'notification:send',  NOW(), NOW()),
  ('scheduler',    '스케줄러',      '/admin/scheduler',     'Clock',           9,  TRUE, 'scheduler:read',   'scheduler:run',      NOW(), NOW()),
  ('admin-roles',  '권한 관리',     '/admin/roles',         'ShieldCheck',     10, TRUE, NULL,               'admin:manage',       NOW(), NOW());
