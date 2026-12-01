ALTER TABLE `Promotion`
  ADD COLUMN `maxUses` INTEGER NULL,
  ADD COLUMN `perCustomerLimit` INTEGER NULL;

CREATE TABLE `CouponRedemption` (
  `id` CHAR(36) NOT NULL,
  `promotionId` CHAR(36) NOT NULL,
  `userId` CHAR(36) NOT NULL,
  `orderId` CHAR(36) NOT NULL,
  `discountAmount` DECIMAL(12, 2) NOT NULL,
  `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `CouponRedemption_orderId_key`(`orderId`),
  INDEX `CouponRedemption_promotionId_idx`(`promotionId`),
  INDEX `CouponRedemption_promotionId_userId_idx`(`promotionId`, `userId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `CouponRedemption`
  ADD CONSTRAINT `CouponRedemption_promotionId_fkey` FOREIGN KEY (`promotionId`) REFERENCES `Promotion`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `CouponRedemption_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `CouponRedemption_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

