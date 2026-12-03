ALTER TABLE `DriverApplication`
  ADD COLUMN `isAvailable` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `lastLocationAt` DATETIME(6) NULL;

CREATE INDEX `DriverApplication_isAvailable_lastLocationAt_idx`
  ON `DriverApplication` (`isAvailable`, `lastLocationAt`);
