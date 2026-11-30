-- Add vendor homepage banner moderation and optional campaign linkage.
ALTER TABLE `Promotion` ADD COLUMN `linkedCampaignId` CHAR(36) NULL;
CREATE INDEX `Promotion_linkedCampaignId_idx` ON `Promotion`(`linkedCampaignId`);

CREATE TABLE `VendorBannerRequest` (
  `id` CHAR(36) NOT NULL,
  `sellerId` CHAR(36) NOT NULL,
  `createdById` CHAR(36) NOT NULL,
  `title` VARCHAR(240) NOT NULL,
  `description` TEXT NOT NULL,
  `desktopImageUrl` VARCHAR(512) NOT NULL,
  `mobileImageUrl` VARCHAR(512) NULL,
  `ctaText` VARCHAR(120) NOT NULL,
  `ctaDestination` VARCHAR(512) NOT NULL,
  `placement` ENUM('HERO_BANNER', 'TOP_PROMO', 'CATEGORY_FEATURE', 'PRODUCT_STRIP', 'OFFER_SECTION', 'SELLER_BANNER', 'SHOP_TOP', 'SHOP_BEFORE_PRODUCTS', 'SHOP_AFTER_PRODUCTS', 'APP_DOWNLOAD_BANNER') NOT NULL DEFAULT 'HERO_BANNER',
  `startsAt` DATETIME(6) NOT NULL,
  `endsAt` DATETIME(6) NOT NULL,
  `campaignId` CHAR(36) NULL,
  `productIds` JSON NOT NULL,
  `vendorNotes` VARCHAR(2000) NULL,
  `status` ENUM('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'CHANGES_REQUESTED') NOT NULL DEFAULT 'SUBMITTED',
  `adminFeedback` VARCHAR(2000) NULL,
  `reviewedById` CHAR(36) NULL,
  `reviewedAt` DATETIME(6) NULL,
  `resultingPromotionId` CHAR(36) NULL,
  `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updatedAt` DATETIME(6) NOT NULL,
  UNIQUE INDEX `VendorBannerRequest_resultingPromotionId_key` (`resultingPromotionId`),
  INDEX `VendorBannerRequest_sellerId_status_createdAt_idx` (`sellerId`, `status`, `createdAt`),
  INDEX `VendorBannerRequest_status_startsAt_endsAt_idx` (`status`, `startsAt`, `endsAt`),
  PRIMARY KEY (`id`),
  CONSTRAINT `VendorBannerRequest_sellerId_fkey` FOREIGN KEY (`sellerId`) REFERENCES `SellerProfile`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `VendorBannerRequest_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `VendorBannerRequest_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `VendorBannerRequest_campaignId_fkey` FOREIGN KEY (`campaignId`) REFERENCES `ProductCampaign`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `VendorBannerRequest_resultingPromotionId_fkey` FOREIGN KEY (`resultingPromotionId`) REFERENCES `Promotion`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `VendorBannerRequestEvent` (
  `id` CHAR(36) NOT NULL,
  `requestId` CHAR(36) NOT NULL,
  `actorId` CHAR(36) NULL,
  `actorRole` VARCHAR(32) NOT NULL,
  `action` VARCHAR(40) NOT NULL,
  `fromStatus` VARCHAR(32) NULL,
  `toStatus` VARCHAR(32) NULL,
  `reason` VARCHAR(2000) NULL,
  `snapshot` JSON NULL,
  `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  INDEX `VendorBannerRequestEvent_requestId_createdAt_idx` (`requestId`, `createdAt`),
  INDEX `VendorBannerRequestEvent_actorId_idx` (`actorId`),
  PRIMARY KEY (`id`),
  CONSTRAINT `VendorBannerRequestEvent_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `VendorBannerRequest`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `VendorBannerRequestEvent_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Promotion`
  ADD CONSTRAINT `Promotion_linkedCampaignId_fkey` FOREIGN KEY (`linkedCampaignId`) REFERENCES `ProductCampaign`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
