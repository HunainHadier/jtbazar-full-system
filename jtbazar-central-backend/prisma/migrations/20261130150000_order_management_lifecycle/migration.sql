-- Order Management lifecycle, append-only events, cancellation quantities and
-- reasoned out-of-stock decisions. Additive and data-preserving: no existing
-- row is deleted, overwritten or re-seeded.

-- Extend existing enums in place so current values remain valid.
ALTER TABLE `Order`
    MODIFY `orderStatus` ENUM(
        'PENDING', 'PENDING_CONFIRMATION', 'CONFIRMED', 'PROCESSING',
        'READY_FOR_DISPATCH', 'SHIPPED', 'OUT_FOR_DELIVERY',
        'PARTIALLY_DELIVERED', 'DELIVERED', 'FAILED', 'RETURNED',
        'CANCELLED', 'PARTIALLY_CANCELLED'
    ) NOT NULL DEFAULT 'PENDING';

ALTER TABLE `Suborder`
    MODIFY `fulfillmentStatus` ENUM(
        'PENDING', 'ACCEPTED', 'PROCESSING', 'READY_FOR_DISPATCH', 'SHIPPED',
        'OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED', 'RETURNED', 'CANCELLED',
        'PARTIALLY_CANCELLED'
    ) NOT NULL DEFAULT 'PENDING';

ALTER TABLE `OrderCancellationRequest`
    MODIFY `requestType` ENUM(
        'CANCEL_ORDER', 'CANCEL_ITEM', 'CANCEL_QUANTITY', 'CANCEL_ALL',
        'RETURN_TO_ORIGIN', 'REPLACE_ITEM', 'WAIT_FOR_RESTOCK'
    ) NOT NULL,
    MODIFY `status` ENUM(
        'PENDING', 'APPROVED', 'REJECTED', 'RTO_IN_TRANSIT',
        'RETURNED_TO_WAREHOUSE', 'COMPLETED', 'CANCELLED'
    ) NOT NULL DEFAULT 'PENDING';

-- Preserve gross and discounted line values so partial cancellation can
-- recalculate subtotal, discount and COD totals with Decimal precision.
ALTER TABLE `OrderItem`
    ADD COLUMN `grossLineTotal` DECIMAL(12, 2) NULL AFTER `lineTotal`,
    ADD COLUMN `discountAmount` DECIMAL(12, 2) NOT NULL DEFAULT 0 AFTER `grossLineTotal`,
    ADD COLUMN `cancelledQuantity` INTEGER NOT NULL DEFAULT 0 AFTER `discountAmount`,
    ADD COLUMN `replacesOrderItemId` CHAR(36) NULL AFTER `cancelledQuantity`,
    ADD INDEX `OrderItem_replacesOrderItemId_idx`(`replacesOrderItemId`);

-- Existing rows keep their original net line total as the gross value when no
-- gross snapshot was recorded by the earlier checkout implementation.
UPDATE `OrderItem`
SET `grossLineTotal` = `lineTotal`
WHERE `grossLineTotal` IS NULL;

SET @negative_cancel_exists = (
    SELECT COUNT(*) FROM `OrderItem` WHERE `cancelledQuantity` > `quantity`
);
SET @check_exists = (
    SELECT COUNT(*)
    FROM information_schema.TABLE_CONSTRAINTS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'OrderItem'
      AND CONSTRAINT_NAME = 'OrderItem_cancelled_quantity_chk'
);
SET @sql = IF(
    @negative_cancel_exists = 0 AND @check_exists = 0,
    'ALTER TABLE `OrderItem` ADD CONSTRAINT `OrderItem_cancelled_quantity_chk` CHECK (`cancelledQuantity` >= 0 AND `cancelledQuantity` <= `quantity`)',
    'SELECT 1'
);
PREPARE statement FROM @sql;
EXECUTE statement;
DEALLOCATE PREPARE statement;

ALTER TABLE `OrderCancellationRequest`
    ADD COLUMN `suborderId` CHAR(36) NULL AFTER `orderId`,
    ADD COLUMN `quantity` INTEGER NULL AFTER `orderItemId`,
    ADD COLUMN `idempotencyKey` VARCHAR(120) NULL AFTER `completedAt`,
    ADD INDEX `OrderCancellationRequest_suborderId_idx`(`suborderId`),
    ADD UNIQUE INDEX `OrderCancellationRequest_requestedBy_idempotencyKey_key`(`requestedBy`, `idempotencyKey`);

ALTER TABLE `VendorPickup`
    ADD COLUMN `suborderId` CHAR(36) NULL AFTER `orderId`,
    ADD COLUMN `consolidatedAt` DATETIME(6) NULL AFTER `vendorNote`,
    ADD COLUMN `consolidatedById` CHAR(36) NULL AFTER `consolidatedAt`,
    ADD COLUMN `consolidationNote` VARCHAR(1000) NULL AFTER `consolidatedById`,
    ADD INDEX `VendorPickup_suborderId_idx`(`suborderId`);

ALTER TABLE `DeliveryBatch`
    ADD COLUMN `consolidatedAt` DATETIME(6) NULL AFTER `deliveryNote`,
    ADD COLUMN `consolidatedById` CHAR(36) NULL AFTER `consolidatedAt`,
    ADD COLUMN `consolidationNote` VARCHAR(1000) NULL AFTER `consolidatedById`;

CREATE TABLE `OrderEvent` (
    `id` CHAR(36) NOT NULL,
    `orderId` CHAR(36) NOT NULL,
    `suborderId` CHAR(36) NULL,
    `orderItemId` CHAR(36) NULL,
    `actorId` CHAR(36) NULL,
    `actorRole` VARCHAR(20) NOT NULL,
    `action` ENUM(
        'STATUS_TRANSITION', 'CANCELLATION', 'STOCK_REPORT',
        'CUSTOMER_DECISION', 'VENDOR_HANDOVER', 'CONSOLIDATION',
        'DELIVERY', 'COD_COLLECTION', 'INTERNAL_NOTE', 'CONFIRMATION_OUTCOME'
    ) NOT NULL,
    `previousStatus` VARCHAR(40) NULL,
    `newStatus` VARCHAR(40) NULL,
    `reason` VARCHAR(1000) NULL,
    `metadata` JSON NOT NULL DEFAULT ('{}'),
    `idempotencyKey` VARCHAR(120) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    UNIQUE INDEX `OrderEvent_idempotencyKey_key`(`idempotencyKey`),
    INDEX `OrderEvent_orderId_createdAt_idx`(`orderId`, `createdAt`),
    INDEX `OrderEvent_suborderId_idx`(`suborderId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `StockUnavailableReport` (
    `id` CHAR(36) NOT NULL,
    `orderId` CHAR(36) NOT NULL,
    `suborderId` CHAR(36) NOT NULL,
    `orderItemId` CHAR(36) NOT NULL,
    `sellerId` CHAR(36) NOT NULL,
    `reportedBy` CHAR(36) NOT NULL,
    `quantity` INTEGER NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `status` ENUM(
        'REPORTED', 'PENDING_CUSTOMER_DECISION', 'REPLACEMENT_PROPOSED',
        'WAITING_FOR_RESTOCK', 'COMPLETED', 'CANCELLED'
    ) NOT NULL DEFAULT 'REPORTED',
    `customerDecision` ENUM('REMOVE', 'REPLACE', 'WAIT', 'CANCEL_ALL') NULL,
    `decisionBy` CHAR(36) NULL,
    `decisionNote` VARCHAR(1000) NULL,
    `decidedAt` DATETIME(6) NULL,
    `replacementProductId` CHAR(36) NULL,
    `replacementVariantId` CHAR(36) NULL,
    `replacementQuantity` INTEGER NULL,
    `replacementUnitPrice` DECIMAL(12, 2) NULL,
    `restockEta` DATETIME(6) NULL,
    `restockResponsibleId` CHAR(36) NULL,
    `idempotencyKey` VARCHAR(120) NULL,
    `adminReviewedAt` DATETIME(6) NULL,
    `adminReviewNote` VARCHAR(1000) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `StockUnavailableReport_orderItemId_key`(`orderItemId`),
    UNIQUE INDEX `StockUnavailableReport_sellerId_idempotencyKey_key`(`sellerId`, `idempotencyKey`),
    INDEX `StockUnavailableReport_orderId_idx`(`orderId`),
    INDEX `StockUnavailableReport_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `OrderEvent`
    ADD CONSTRAINT `OrderEvent_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT `OrderEvent_suborderId_fkey` FOREIGN KEY (`suborderId`) REFERENCES `Suborder`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
    ADD CONSTRAINT `OrderEvent_orderItemId_fkey` FOREIGN KEY (`orderItemId`) REFERENCES `OrderItem`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `StockUnavailableReport`
    ADD CONSTRAINT `StockUnavailableReport_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT `StockUnavailableReport_suborderId_fkey` FOREIGN KEY (`suborderId`) REFERENCES `Suborder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT `StockUnavailableReport_orderItemId_fkey` FOREIGN KEY (`orderItemId`) REFERENCES `OrderItem`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT `StockUnavailableReport_sellerId_fkey` FOREIGN KEY (`sellerId`) REFERENCES `SellerProfile`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT `StockUnavailableReport_replacementProductId_fkey` FOREIGN KEY (`replacementProductId`) REFERENCES `Product`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
    ADD CONSTRAINT `StockUnavailableReport_replacementVariantId_fkey` FOREIGN KEY (`replacementVariantId`) REFERENCES `ProductVariant`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `VendorPickup`
    ADD CONSTRAINT `VendorPickup_suborderId_fkey` FOREIGN KEY (`suborderId`) REFERENCES `Suborder`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `OrderItem`
    ADD CONSTRAINT `OrderItem_replacesOrderItemId_fkey` FOREIGN KEY (`replacesOrderItemId`) REFERENCES `OrderItem`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
