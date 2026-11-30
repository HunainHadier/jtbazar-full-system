-- AlterTable
ALTER TABLE `order` MODIFY `confirmationStatus` ENUM('PENDING', 'CONFIRMED', 'NOT_REACHABLE', 'CANCELLED', 'DECLINED') NOT NULL DEFAULT 'PENDING';

-- AlterTable
ALTER TABLE `orderevent` MODIFY `action` ENUM('STATUS_TRANSITION', 'CANCELLATION', 'STOCK_REPORT', 'CUSTOMER_DECISION', 'VENDOR_HANDOVER', 'CONSOLIDATION', 'DELIVERY', 'COD_COLLECTION', 'INTERNAL_NOTE', 'CONFIRMATION_OUTCOME', 'CUSTOMER_CONFIRMATION', 'FULFILLMENT_ACCEPTANCE', 'FULFILLMENT_DECLINE', 'PLATFORM_ACCEPTANCE', 'PLATFORM_TAKEOVER', 'TAKEOVER_APPROVAL') NOT NULL;

-- AlterTable
ALTER TABLE `suborder` ADD COLUMN `acceptanceNote` VARCHAR(1000) NULL,
    ADD COLUMN `acceptanceStatus` ENUM('PENDING', 'ACCEPTED', 'DECLINED', 'NOT_REACHABLE') NOT NULL DEFAULT 'PENDING',
    ADD COLUMN `acceptedAt` DATETIME(6) NULL,
    ADD COLUMN `acceptedById` CHAR(36) NULL,
    ADD COLUMN `declineReason` VARCHAR(1000) NULL;

-- CreateTable
CREATE TABLE `PlatformTakeover` (
    `id` CHAR(36) NOT NULL,
    `orderId` CHAR(36) NOT NULL,
    `orderItemId` CHAR(36) NOT NULL,
    `fromSuborderId` CHAR(36) NOT NULL,
    `fromSellerId` CHAR(36) NULL,
    `toSuborderId` CHAR(36) NOT NULL,
    `quantity` INTEGER NOT NULL,
    `reason` VARCHAR(1000) NOT NULL,
    `sourceReference` VARCHAR(1000) NOT NULL,
    `sourceProductId` CHAR(36) NOT NULL,
    `sourceVariantId` CHAR(36) NULL,
    `sourcingCost` DECIMAL(12, 2) NOT NULL,
    `originalUnitPrice` DECIMAL(12, 2) NOT NULL,
    `approvedUnitPrice` DECIMAL(12, 2) NOT NULL,
    `margin` DECIMAL(12, 2) NOT NULL,
    `specificationChanged` BOOLEAN NOT NULL DEFAULT false,
    `priceChanged` BOOLEAN NOT NULL DEFAULT false,
    `customerApprovalRequired` BOOLEAN NOT NULL DEFAULT false,
    `status` ENUM('PENDING_APPROVAL', 'APPROVED', 'COMPLETED', 'DECLINED', 'CANCELLED') NOT NULL DEFAULT 'PENDING_APPROVAL',
    `originalProductSnapshot` JSON NULL,
    `originalVariantSnapshot` JSON NULL,
    `customerDecisionNote` VARCHAR(1000) NULL,
    `customerDecidedAt` DATETIME(6) NULL,
    `customerDecidedById` CHAR(36) NULL,
    `actorId` CHAR(36) NOT NULL,
    `idempotencyKey` VARCHAR(120) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `completedAt` DATETIME(6) NULL,

    UNIQUE INDEX `PlatformTakeover_idempotencyKey_key`(`idempotencyKey`),
    INDEX `PlatformTakeover_orderId_idx`(`orderId`),
    INDEX `PlatformTakeover_orderItemId_idx`(`orderItemId`),
    INDEX `PlatformTakeover_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Suborder_acceptanceStatus_idx` ON `Suborder`(`acceptanceStatus`);

-- AddForeignKey
ALTER TABLE `Suborder` ADD CONSTRAINT `Suborder_acceptedById_fkey` FOREIGN KEY (`acceptedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PlatformTakeover` ADD CONSTRAINT `PlatformTakeover_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PlatformTakeover` ADD CONSTRAINT `PlatformTakeover_orderItemId_fkey` FOREIGN KEY (`orderItemId`) REFERENCES `OrderItem`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PlatformTakeover` ADD CONSTRAINT `PlatformTakeover_fromSuborderId_fkey` FOREIGN KEY (`fromSuborderId`) REFERENCES `Suborder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PlatformTakeover` ADD CONSTRAINT `PlatformTakeover_toSuborderId_fkey` FOREIGN KEY (`toSuborderId`) REFERENCES `Suborder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
