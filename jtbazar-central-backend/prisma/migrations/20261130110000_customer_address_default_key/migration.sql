-- Keep one default address per customer without limiting non-default addresses.
-- The application writes the owner id into defaultScopeKey only for the default row.
SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND LOWER(TABLE_NAME) = 'address'
    AND COLUMN_NAME = 'defaultScopeKey'
);
SET @sql = IF(
  @column_exists = 0,
  'ALTER TABLE `Address` ADD COLUMN `defaultScopeKey` CHAR(36) NULL',
  'SELECT 1'
);
PREPARE statement FROM @sql;
EXECUTE statement;
DEALLOCATE PREPARE statement;

UPDATE `Address`
SET `defaultScopeKey` = `userId`
WHERE `isDefault` = 1 AND `defaultScopeKey` IS NULL;

SET @index_exists = (
  SELECT COUNT(*)
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND LOWER(TABLE_NAME) = 'address'
    AND INDEX_NAME = 'Address_defaultScopeKey_key'
);
SET @sql = IF(
  @index_exists = 0,
  'CREATE UNIQUE INDEX `Address_defaultScopeKey_key` ON `Address`(`defaultScopeKey`)',
  'SELECT 1'
);
PREPARE statement FROM @sql;
EXECUTE statement;
DEALLOCATE PREPARE statement;
