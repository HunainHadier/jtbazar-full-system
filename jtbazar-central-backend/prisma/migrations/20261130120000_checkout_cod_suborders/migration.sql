-- Additive Checkout / COD foundation: one parent Order with one Suborder per
-- fulfilment owner. Existing flat OrderItem rows, admin/vendor contracts,
-- delivery batches, driver assignments and settlements remain unchanged.

ALTER TABLE `Order`
    ADD COLUMN `idempotencyFingerprint` CHAR(64) NULL,
    ADD COLUMN `idempotencyResponse` JSON NULL,
    ADD COLUMN `pricingBreakdown` JSON NULL;

CREATE TABLE `Suborder` (
    `id` CHAR(36) NOT NULL,
    `orderId` CHAR(36) NOT NULL,
    `suborderNumber` VARCHAR(60) NOT NULL,
    `ownerType` VARCHAR(20) NOT NULL,
    `ownerKey` VARCHAR(80) NOT NULL,
    `sellerId` CHAR(36) NULL,
    `sellerNameSnapshot` VARCHAR(160) NULL,
    `itemSubtotal` DECIMAL(12, 2) NOT NULL,
    `discountAmount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `deliveryFeeAllocated` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `codExpectedAmount` DECIMAL(12, 2) NOT NULL,
    `total` DECIMAL(12, 2) NOT NULL,
    `itemCount` INTEGER NOT NULL,
    `fulfillmentStatus` ENUM('PENDING', 'ACCEPTED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `Suborder_suborderNumber_key`(`suborderNumber`),
    UNIQUE INDEX `Suborder_orderId_ownerKey_key`(`orderId`, `ownerKey`),
    INDEX `Suborder_orderId_idx`(`orderId`),
    INDEX `Suborder_sellerId_idx`(`sellerId`),
    INDEX `Suborder_fulfillmentStatus_idx`(`fulfillmentStatus`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `OrderItem`
    ADD COLUMN `suborderId` CHAR(36) NULL,
    ADD INDEX `OrderItem_suborderId_idx`(`suborderId`);

ALTER TABLE `Suborder`
    ADD CONSTRAINT `Suborder_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT `Suborder_sellerId_fkey` FOREIGN KEY (`sellerId`) REFERENCES `SellerProfile`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `OrderItem`
    ADD CONSTRAINT `OrderItem_suborderId_fkey` FOREIGN KEY (`suborderId`) REFERENCES `Suborder`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Prevent future negative inventory without modifying any existing row.
-- If an existing row is already negative, the data-safe fallback leaves the
-- database unchanged rather than deleting or overwriting history.
SET @negative_inventory = (
    SELECT COUNT(*) FROM `Inventory` WHERE `quantity` < 0
);
SET @check_exists = (
    SELECT COUNT(*)
    FROM information_schema.TABLE_CONSTRAINTS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'Inventory'
      AND CONSTRAINT_NAME = 'Inventory_quantity_nonnegative_chk'
);
SET @sql = IF(
    @negative_inventory = 0 AND @check_exists = 0,
    'ALTER TABLE `Inventory` ADD CONSTRAINT `Inventory_quantity_nonnegative_chk` CHECK (`quantity` >= 0)',
    'SELECT 1'
);
PREPARE statement FROM @sql;
EXECUTE statement;
DEALLOCATE PREPARE statement;
