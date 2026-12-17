-- 반려된 신고 재신고 허용: 신고자·대상 유니크 제약을 일반 인덱스로 변경
CREATE INDEX `reports_reporterIdx_targetType_targetId_idx` ON `reports`(`reporterIdx`, `targetType`, `targetId`);
DROP INDEX `reports_reporterIdx_targetType_targetId_key` ON `reports`;
