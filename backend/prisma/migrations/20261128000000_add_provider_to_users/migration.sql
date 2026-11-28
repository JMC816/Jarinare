ALTER TABLE `users`
  ADD COLUMN `provider` VARCHAR(20) NULL;

-- 비밀번호가 있는 기존 회원은 이메일 가입으로 간주
UPDATE `users` SET `provider` = 'email' WHERE `password` IS NOT NULL;
