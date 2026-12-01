-- Idempotency records for manually recorded refunds and vendor settlements.
-- Columns are nullable so existing financial history is preserved unchanged.
ALTER TABLE `RefundRecord`
  ADD COLUMN `idempotencyKey` VARCHAR(120) NULL,
  ADD COLUMN `idempotencyFingerprint` CHAR(64) NULL,
  ADD UNIQUE INDEX `RefundRecord_idempotencyKey_key`(`idempotencyKey`);

ALTER TABLE `SettlementBatch`
  ADD COLUMN `idempotencyKey` VARCHAR(120) NULL,
  ADD COLUMN `idempotencyFingerprint` CHAR(64) NULL,
  ADD UNIQUE INDEX `SettlementBatch_idempotencyKey_key`(`idempotencyKey`);
