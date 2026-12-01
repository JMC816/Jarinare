-- 어드민이 입력한 포인트 지급·차감 사유 (기존 이력은 NULL)
ALTER TABLE `point_histories`
  ADD COLUMN `memo` VARCHAR(255) NULL;
