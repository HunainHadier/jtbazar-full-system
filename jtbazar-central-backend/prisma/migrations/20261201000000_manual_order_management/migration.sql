-- AlterTable
ALTER TABLE `order` ADD COLUMN `consentEvidence` VARCHAR(1000) NULL,
    ADD COLUMN `consentRecordedAt` DATETIME(6) NULL,
    ADD COLUMN `consentRecordedById` CHAR(36) NULL,
    ADD COLUMN `consentStatus` ENUM('PENDING', 'RECORDED', 'DECLINED', 'NOT_REACHABLE') NOT NULL DEFAULT 'PENDING',
    ADD COLUMN `createdById` CHAR(36) NULL,
    ADD COLUMN `customerPhoneVerified` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `manualChannel` ENUM('WHATSAPP', 'PHONE_CALL', 'FACEBOOK', 'INSTAGRAM', 'DIRECT_CUSTOMER', 'OTHER') NULL,
    ADD COLUMN `manualChannelNote` VARCHAR(200) NULL,
    ADD COLUMN `manualIdempotencyKey` VARCHAR(120) NULL,
    ADD COLUMN `manualRequestFingerprint` CHAR(64) NULL,
    ADD COLUMN `manualStockRequired` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `manualStockReserved` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `phoneVerificationEvidence` VARCHAR(1000) NULL,
    ADD COLUMN `phoneVerifiedAt` DATETIME(6) NULL,
    ADD COLUMN `phoneVerifiedById` CHAR(36) NULL;

-- AlterTable
ALTER TABLE `orderevent` MODIFY `action` ENUM('STATUS_TRANSITION', 'CANCELLATION', 'STOCK_REPORT', 'CUSTOMER_DECISION', 'VENDOR_HANDOVER', 'CONSOLIDATION', 'DELIVERY', 'COD_COLLECTION', 'INTERNAL_NOTE', 'CONFIRMATION_OUTCOME', 'CUSTOMER_CONFIRMATION', 'FULFILLMENT_ACCEPTANCE', 'FULFILLMENT_DECLINE', 'PLATFORM_ACCEPTANCE', 'PLATFORM_TAKEOVER', 'TAKEOVER_APPROVAL', 'MANUAL_ORDER_CREATED', 'MANUAL_DRAFT_SAVED', 'MANUAL_DRAFT_CONVERTED', 'MANUAL_STOCK_RESERVED', 'MANUAL_STOCK_RESERVATION_FAILED') NOT NULL;

-- CreateTable
CREATE TABLE `ManualOrderDraft` (
    `id` CHAR(36) NOT NULL,
    `status` ENUM('DRAFT', 'CONVERTED', 'DISCARDED') NOT NULL DEFAULT 'DRAFT',
    `channel` ENUM('WHATSAPP', 'PHONE_CALL', 'FACEBOOK', 'INSTAGRAM', 'DIRECT_CUSTOMER', 'OTHER') NOT NULL,
    `channelNote` VARCHAR(200) NULL,
    `customerId` CHAR(36) NULL,
    `customerName` VARCHAR(150) NOT NULL,
    `customerPhone` VARCHAR(32) NOT NULL,
    `customerEmail` VARCHAR(254) NULL,
    `shippingAddress` JSON NOT NULL,
    `customerNote` VARCHAR(1000) NULL,
    `items` JSON NOT NULL,
    `pricingBreakdown` JSON NULL,
    `deliveryLat` DECIMAL(10, 7) NULL,
    `deliveryLng` DECIMAL(10, 7) NULL,
    `deliveryLocationName` VARCHAR(300) NULL,
    `consentEvidence` VARCHAR(1000) NULL,
    `phoneVerificationEvidence` VARCHAR(1000) NULL,
    `idempotencyKey` VARCHAR(120) NOT NULL,
    `fingerprint` CHAR(64) NOT NULL,
    `createdById` CHAR(36) NOT NULL,
    `convertedOrderId` CHAR(36) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,
    `convertedAt` DATETIME(6) NULL,

    UNIQUE INDEX `ManualOrderDraft_idempotencyKey_key`(`idempotencyKey`),
    UNIQUE INDEX `ManualOrderDraft_convertedOrderId_key`(`convertedOrderId`),
    INDEX `ManualOrderDraft_status_idx`(`status`),
    INDEX `ManualOrderDraft_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `Order_manualIdempotencyKey_key` ON `Order`(`manualIdempotencyKey`);

-- CreateIndex
CREATE INDEX `Order_manualChannel_idx` ON `Order`(`manualChannel`);

-- CreateIndex
CREATE INDEX `Order_createdById_idx` ON `Order`(`createdById`);

-- AddForeignKey
ALTER TABLE `Order` ADD CONSTRAINT `Order_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Order` ADD CONSTRAINT `Order_phoneVerifiedById_fkey` FOREIGN KEY (`phoneVerifiedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Order` ADD CONSTRAINT `Order_consentRecordedById_fkey` FOREIGN KEY (`consentRecordedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ManualOrderDraft` ADD CONSTRAINT `ManualOrderDraft_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ManualOrderDraft` ADD CONSTRAINT `ManualOrderDraft_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ManualOrderDraft` ADD CONSTRAINT `ManualOrderDraft_convertedOrderId_fkey` FOREIGN KEY (`convertedOrderId`) REFERENCES `Order`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
