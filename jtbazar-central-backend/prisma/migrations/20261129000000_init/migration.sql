-- CreateTable
CREATE TABLE `User` (
    `id` CHAR(36) NOT NULL,
    `email` VARCHAR(254) NOT NULL,
    `googleSubject` VARCHAR(255) NULL,
    `passwordHash` VARCHAR(255) NOT NULL,
    `fullName` VARCHAR(150) NULL,
    `phone` VARCHAR(32) NULL,
    `avatarUrl` VARCHAR(512) NULL,
    `status` ENUM('ACTIVE', 'SUSPENDED', 'DELETED') NOT NULL DEFAULT 'ACTIVE',
    `suspensionReason` VARCHAR(1000) NULL,
    `suspendedAt` DATETIME(6) NULL,
    `suspendedById` CHAR(36) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `User_email_key`(`email`),
    UNIQUE INDEX `User_googleSubject_key`(`googleSubject`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `UserRole` (
    `userId` CHAR(36) NOT NULL,
    `role` ENUM('CUSTOMER', 'VENDOR', 'ADMIN', 'DRIVER') NOT NULL,
    `assignedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `assignedById` CHAR(36) NULL,

    INDEX `UserRole_assignedById_idx`(`assignedById`),
    PRIMARY KEY (`userId`, `role`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RefreshToken` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `tokenHash` CHAR(64) NOT NULL,
    `familyId` CHAR(36) NOT NULL,
    `expiresAt` DATETIME(6) NOT NULL,
    `revokedAt` DATETIME(6) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    UNIQUE INDEX `RefreshToken_tokenHash_key`(`tokenHash`),
    INDEX `RefreshToken_userId_idx`(`userId`),
    INDEX `RefreshToken_familyId_idx`(`familyId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MfaFactor` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `type` ENUM('TOTP') NOT NULL DEFAULT 'TOTP',
    `secretEncrypted` TEXT NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `verifiedAt` DATETIME(6) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    UNIQUE INDEX `MfaFactor_userId_type_key`(`userId`, `type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AuthChallenge` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `kind` ENUM('LOGIN_OTP', 'PASSWORD_VERIFY', 'MFA', 'EMAIL_VERIFY') NOT NULL,
    `tokenHash` CHAR(64) NOT NULL,
    `codeHash` CHAR(64) NULL,
    `expiresAt` DATETIME(6) NOT NULL,
    `consumedAt` DATETIME(6) NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `ipHash` CHAR(64) NULL,
    `deviceHash` CHAR(64) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    UNIQUE INDEX `AuthChallenge_tokenHash_key`(`tokenHash`),
    INDEX `AuthChallenge_userId_kind_idx`(`userId`, `kind`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Address` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `recipientName` VARCHAR(150) NOT NULL,
    `phone` VARCHAR(32) NOT NULL,
    `line1` VARCHAR(240) NOT NULL,
    `line2` VARCHAR(240) NULL,
    `city` VARCHAR(120) NOT NULL,
    `province` VARCHAR(120) NULL,
    `postalCode` VARCHAR(32) NULL,
    `deliveryInstructions` VARCHAR(500) NULL,
    `locationLabel` VARCHAR(60) NULL,
    `latitude` DECIMAL(10, 7) NULL,
    `longitude` DECIMAL(10, 7) NULL,
    `isDefault` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `Address_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Category` (
    `id` CHAR(36) NOT NULL,
    `parentId` CHAR(36) NULL,
    `name` VARCHAR(160) NOT NULL,
    `slug` VARCHAR(160) NOT NULL,
    `description` TEXT NULL,
    `eyebrow` VARCHAR(160) NULL,
    `imageUrl` VARCHAR(512) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT false,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `seoTitle` VARCHAR(200) NULL,
    `seoDescription` VARCHAR(500) NULL,
    `isComingSoon` BOOLEAN NOT NULL DEFAULT false,
    `isFoodCategory` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `Category_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SellerProfile` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `shopName` VARCHAR(160) NOT NULL,
    `slug` VARCHAR(160) NOT NULL,
    `description` VARCHAR(2000) NOT NULL DEFAULT '',
    `contactEmail` VARCHAR(254) NULL,
    `phone` VARCHAR(32) NULL,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED') NOT NULL DEFAULT 'PENDING',
    `rejectionReason` VARCHAR(1000) NULL,
    `reviewedById` CHAR(36) NULL,
    `reviewedAt` DATETIME(6) NULL,
    `documentPath` VARCHAR(512) NULL,
    `shopImageUrl` VARCHAR(512) NULL,
    `shopLat` DECIMAL(10, 7) NULL,
    `shopLng` DECIMAL(10, 7) NULL,
    `shopLocationLabel` VARCHAR(160) NOT NULL DEFAULT '',
    `showShopOnMap` BOOLEAN NOT NULL DEFAULT false,
    `minimumOrderValue` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `shopIsOpen` BOOLEAN NOT NULL DEFAULT true,
    `preparationMinutes` INTEGER NOT NULL DEFAULT 30,
    `currentAddress` TEXT NULL,
    `completeAddress` TEXT NULL,
    `vendorLocked` BOOLEAN NOT NULL DEFAULT false,
    `vendorLockedAt` DATETIME(6) NULL,
    `vendorLockedById` CHAR(36) NULL,
    `vendorLockReason` VARCHAR(1000) NULL,
    `vendorType` VARCHAR(40) NULL,
    `ownerFullName` VARCHAR(150) NULL,
    `cnicNumber` VARCHAR(32) NULL,
    `cnicFrontPath` VARCHAR(512) NULL,
    `cnicBackPath` VARCHAR(512) NULL,
    `shopLocationText` VARCHAR(500) NULL,
    `shopHours` JSON NOT NULL,
    `businessType` VARCHAR(40) NOT NULL DEFAULT 'individual_seller',
    `allowPublishingWithoutReview` BOOLEAN NOT NULL DEFAULT false,
    `commissionEnabled` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `SellerProfile_userId_key`(`userId`),
    UNIQUE INDEX `SellerProfile_slug_key`(`slug`),
    INDEX `SellerProfile_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Product` (
    `id` CHAR(36) NOT NULL,
    `categoryId` CHAR(36) NULL,
    `sellerId` CHAR(36) NULL,
    `name` VARCHAR(240) NOT NULL,
    `slug` VARCHAR(240) NOT NULL,
    `sku` VARCHAR(120) NULL,
    `shortDescription` VARCHAR(500) NOT NULL DEFAULT '',
    `description` TEXT NULL,
    `price` DECIMAL(12, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'PKR',
    `specifications` JSON NOT NULL,
    `publicationStatus` ENUM('DRAFT', 'PUBLISHED', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
    `isFeatured` BOOLEAN NOT NULL DEFAULT false,
    `trackInventory` BOOLEAN NOT NULL DEFAULT true,
    `weightGrams` INTEGER NULL,
    `dimensions` JSON NOT NULL,
    `seoTitle` VARCHAR(200) NULL,
    `seoDescription` VARCHAR(500) NULL,
    `moderationStatus` ENUM('PENDING_REVIEW', 'APPROVED', 'REJECTED', 'HIDDEN', 'ARCHIVED') NOT NULL DEFAULT 'APPROVED',
    `moderatedById` CHAR(36) NULL,
    `moderatedAt` DATETIME(6) NULL,
    `moderationReason` VARCHAR(1000) NULL,
    `supplierCost` DECIMAL(12, 2) NULL,
    `fulfillmentExpense` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `minimumProfit` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `costUpdatedAt` DATETIME(6) NULL,
    `stockVerificationStatus` ENUM('UNVERIFIED', 'VERIFIED', 'STALE', 'PAUSED') NOT NULL DEFAULT 'UNVERIFIED',
    `isDailyItem` BOOLEAN NOT NULL DEFAULT false,
    `dailyAvailableQuantity` INTEGER NOT NULL DEFAULT 0,
    `dailyMinimumQuantity` INTEGER NOT NULL DEFAULT 1,
    `dailyAvailableOn` DATE NULL,
    `vendorHidden` BOOLEAN NOT NULL DEFAULT false,
    `vendorHiddenAt` DATETIME(6) NULL,
    `foodSellingUnit` VARCHAR(20) NULL,
    `foodQuantityIncrement` INTEGER NULL,
    `foodMinimumQuantity` INTEGER NULL,
    `foodUnitPrice` DECIMAL(12, 2) NULL,
    `discountPercent` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    `dailyStatus` ENUM('AVAILABLE', 'NOT_TODAY', 'COMING_SOON') NOT NULL DEFAULT 'AVAILABLE',
    `foodProductType` VARCHAR(80) NULL,
    `foodMetadata` JSON NOT NULL,
    `vendorBasePrice` DECIMAL(12, 2) NOT NULL,
    `commissionPercent` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    `commissionAmount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `Product_slug_key`(`slug`),
    INDEX `Product_sellerId_idx`(`sellerId`),
    INDEX `Product_categoryId_idx`(`categoryId`),
    INDEX `Product_moderationStatus_idx`(`moderationStatus`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProductMedia` (
    `id` CHAR(36) NOT NULL,
    `productId` CHAR(36) NOT NULL,
    `kind` ENUM('IMAGE', 'VIDEO') NOT NULL,
    `url` VARCHAR(512) NOT NULL,
    `storageKey` VARCHAR(512) NOT NULL,
    `altText` VARCHAR(300) NOT NULL DEFAULT '',
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `isPrimary` BOOLEAN NOT NULL DEFAULT false,
    `durationSeconds` INTEGER NULL,
    `fileSizeBytes` BIGINT NULL,
    `mimeType` VARCHAR(80) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    UNIQUE INDEX `ProductMedia_storageKey_key`(`storageKey`),
    INDEX `ProductMedia_productId_kind_idx`(`productId`, `kind`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProductVariant` (
    `id` CHAR(36) NOT NULL,
    `productId` CHAR(36) NOT NULL,
    `optionLabel` VARCHAR(80) NOT NULL,
    `optionValue` VARCHAR(120) NOT NULL,
    `sku` VARCHAR(120) NULL,
    `priceOverride` DECIMAL(12, 2) NULL,
    `attributes` JSON NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `imageUrl` VARCHAR(512) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `ProductVariant_productId_idx`(`productId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Inventory` (
    `id` CHAR(36) NOT NULL,
    `productId` CHAR(36) NOT NULL,
    `variantId` CHAR(36) NULL,
    `quantity` INTEGER NOT NULL DEFAULT 0,
    `lowStockThreshold` INTEGER NULL,
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `Inventory_productId_idx`(`productId`),
    UNIQUE INDEX `Inventory_productId_variantId_key`(`productId`, `variantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `InventoryMovement` (
    `id` CHAR(36) NOT NULL,
    `productId` CHAR(36) NOT NULL,
    `variantId` CHAR(36) NULL,
    `quantityDelta` INTEGER NOT NULL,
    `movementType` ENUM('PURCHASE', 'SALE', 'ADJUSTMENT', 'RETURN', 'DAMAGE') NOT NULL,
    `referenceId` CHAR(36) NULL,
    `note` VARCHAR(1000) NULL,
    `actorId` CHAR(36) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `InventoryMovement_productId_idx`(`productId`),
    INDEX `InventoryMovement_variantId_idx`(`variantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Review` (
    `id` CHAR(36) NOT NULL,
    `targetType` ENUM('PRODUCT', 'SELLER') NOT NULL,
    `productId` CHAR(36) NULL,
    `sellerId` CHAR(36) NULL,
    `orderId` CHAR(36) NOT NULL,
    `buyerId` CHAR(36) NOT NULL,
    `rating` INTEGER NOT NULL,
    `title` VARCHAR(120) NULL,
    `comment` VARCHAR(2000) NULL,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'APPROVED',
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `Review_targetType_productId_idx`(`targetType`, `productId`),
    INDEX `Review_targetType_sellerId_idx`(`targetType`, `sellerId`),
    UNIQUE INDEX `Review_buyerId_orderId_targetType_productId_sellerId_key`(`buyerId`, `orderId`, `targetType`, `productId`, `sellerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProductDeletionRequest` (
    `id` CHAR(36) NOT NULL,
    `productId` CHAR(36) NOT NULL,
    `sellerId` CHAR(36) NOT NULL,
    `requestedById` CHAR(36) NOT NULL,
    `reason` VARCHAR(1000) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `adminNote` VARCHAR(1000) NULL,
    `reviewedById` CHAR(36) NULL,
    `reviewedAt` DATETIME(6) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CartItem` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `productId` CHAR(36) NOT NULL,
    `variantId` CHAR(36) NULL,
    `quantity` INTEGER NOT NULL DEFAULT 1,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `CartItem_userId_productId_variantId_key`(`userId`, `productId`, `variantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `WishlistItem` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `productId` CHAR(36) NOT NULL,
    `variantId` CHAR(36) NULL,
    `addedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    UNIQUE INDEX `WishlistItem_userId_productId_variantId_key`(`userId`, `productId`, `variantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Order` (
    `id` CHAR(36) NOT NULL,
    `source` ENUM('WEBSITE', 'ANDROID', 'MANUAL') NOT NULL DEFAULT 'WEBSITE',
    `orderNumber` VARCHAR(40) NOT NULL,
    `platform` VARCHAR(20) NULL,
    `customerId` CHAR(36) NULL,
    `customerName` VARCHAR(150) NOT NULL,
    `customerPhone` VARCHAR(32) NOT NULL,
    `customerEmail` VARCHAR(254) NULL,
    `shippingAddress` JSON NOT NULL,
    `customerNote` VARCHAR(1000) NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'PKR',
    `subtotal` DECIMAL(12, 2) NOT NULL,
    `deliveryFee` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `discountAmount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `total` DECIMAL(12, 2) NOT NULL,
    `orderStatus` ENUM('PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'PARTIALLY_DELIVERED', 'DELIVERED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `paymentMethod` ENUM('UNCONFIRMED', 'COD', 'BANK_TRANSFER', 'CARD', 'CASH', 'OTHER') NOT NULL DEFAULT 'UNCONFIRMED',
    `paymentStatus` ENUM('PENDING', 'UNPAID', 'PARTIALLY_PAID', 'PAID', 'FAILED', 'REFUNDED') NOT NULL DEFAULT 'PENDING',
    `confirmationStatus` ENUM('PENDING', 'CONFIRMED', 'NOT_REACHABLE', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `confirmedAt` DATETIME(6) NULL,
    `confirmedById` CHAR(36) NULL,
    `confirmationNote` VARCHAR(1000) NULL,
    `expectedDeliveryDate` DATE NULL,
    `deliveryWindowStart` VARCHAR(8) NULL,
    `deliveryWindowEnd` VARCHAR(8) NULL,
    `deliveryNote` VARCHAR(1000) NULL,
    `deliveryTimingConfirmedAt` DATETIME(6) NULL,
    `deliveryTimingConfirmedById` CHAR(36) NULL,
    `deliveredAt` DATETIME(6) NULL,
    `deliveryLat` DECIMAL(10, 7) NULL,
    `deliveryLng` DECIMAL(10, 7) NULL,
    `deliveryLocationName` VARCHAR(300) NULL,
    `deliveryLocationCapturedAt` DATETIME(6) NULL,
    `idempotencyKey` VARCHAR(120) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `Order_orderNumber_key`(`orderNumber`),
    INDEX `Order_orderStatus_idx`(`orderStatus`),
    INDEX `Order_source_idx`(`source`),
    INDEX `Order_createdAt_idx`(`createdAt`),
    UNIQUE INDEX `Order_customerId_idempotencyKey_key`(`customerId`, `idempotencyKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `OrderItem` (
    `id` CHAR(36) NOT NULL,
    `orderId` CHAR(36) NOT NULL,
    `productId` CHAR(36) NULL,
    `variantId` CHAR(36) NULL,
    `sellerId` CHAR(36) NULL,
    `productNameSnapshot` VARCHAR(240) NOT NULL,
    `skuSnapshot` VARCHAR(120) NULL,
    `variantSnapshot` JSON NOT NULL,
    `productSnapshot` JSON NOT NULL,
    `quantity` INTEGER NOT NULL,
    `unitPrice` DECIMAL(12, 2) NOT NULL,
    `lineTotal` DECIMAL(12, 2) NOT NULL,
    `vendorFulfillmentStatus` ENUM('PENDING', 'ACCEPTED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `trackingNumber` VARCHAR(120) NULL,
    `trackingUrl` VARCHAR(512) NULL,
    `vendorNote` VARCHAR(1000) NULL,
    `vendorUpdatedAt` DATETIME(6) NULL,
    `collectedAmount` DECIMAL(12, 2) NULL,
    `collectedAt` DATETIME(6) NULL,
    `deliveryStatus` ENUM('PENDING', 'READY', 'DELIVERED') NOT NULL DEFAULT 'PENDING',
    `vendorBasePriceSnapshot` DECIMAL(12, 2) NULL,
    `commissionPercentSnapshot` DECIMAL(5, 2) NULL,
    `commissionAmountSnapshot` DECIMAL(12, 2) NULL,
    `stockUnavailableAt` DATETIME(6) NULL,
    `stockArrangedDeadlineAt` DATETIME(6) NULL,
    `stockUnavailableNote` VARCHAR(1000) NULL,
    `deliveryBatchId` CHAR(36) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `OrderItem_orderId_idx`(`orderId`),
    INDEX `OrderItem_sellerId_idx`(`sellerId`),
    INDEX `OrderItem_deliveryBatchId_idx`(`deliveryBatchId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PaymentTransaction` (
    `id` CHAR(36) NOT NULL,
    `orderId` CHAR(36) NOT NULL,
    `provider` VARCHAR(80) NOT NULL,
    `providerReference` VARCHAR(200) NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'PKR',
    `status` ENUM('PENDING', 'UNPAID', 'PARTIALLY_PAID', 'PAID', 'FAILED', 'REFUNDED') NOT NULL DEFAULT 'PENDING',
    `safeMetadata` JSON NOT NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `PaymentTransaction_orderId_idx`(`orderId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AdminOrderNote` (
    `id` CHAR(36) NOT NULL,
    `orderId` CHAR(36) NOT NULL,
    `createdBy` CHAR(36) NOT NULL,
    `note` VARCHAR(4000) NOT NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `AdminOrderNote_orderId_idx`(`orderId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `OrderCancellationRequest` (
    `id` CHAR(36) NOT NULL,
    `orderId` CHAR(36) NOT NULL,
    `orderItemId` CHAR(36) NULL,
    `requestedBy` CHAR(36) NOT NULL,
    `requesterRole` ENUM('CUSTOMER', 'VENDOR', 'ADMIN') NOT NULL,
    `requestType` ENUM('CANCEL_ORDER', 'CANCEL_ITEM', 'RETURN_TO_ORIGIN') NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'RTO_IN_TRANSIT', 'RETURNED_TO_WAREHOUSE', 'COMPLETED') NOT NULL DEFAULT 'PENDING',
    `decisionById` CHAR(36) NULL,
    `decisionNote` VARCHAR(1000) NULL,
    `decidedAt` DATETIME(6) NULL,
    `returnedAt` DATETIME(6) NULL,
    `completedAt` DATETIME(6) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `OrderCancellationRequest_orderId_idx`(`orderId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `VendorPickup` (
    `id` CHAR(36) NOT NULL,
    `orderId` CHAR(36) NOT NULL,
    `sellerId` CHAR(36) NOT NULL,
    `status` ENUM('AWAITING_VENDOR', 'READY_FOR_PICKUP', 'PICKED_UP', 'CANCELLED') NOT NULL DEFAULT 'AWAITING_VENDOR',
    `readyAt` DATETIME(6) NULL,
    `pickedUpAt` DATETIME(6) NULL,
    `vendorNote` VARCHAR(1000) NULL,
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `VendorPickup_status_idx`(`status`),
    UNIQUE INDEX `VendorPickup_orderId_sellerId_key`(`orderId`, `sellerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DeliveryBatch` (
    `id` CHAR(36) NOT NULL,
    `batchNumber` VARCHAR(40) NOT NULL,
    `customerId` CHAR(36) NULL,
    `customerPhone` VARCHAR(32) NOT NULL,
    `status` ENUM('SCHEDULED', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED') NOT NULL DEFAULT 'SCHEDULED',
    `deliveryFee` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `feeAdjustmentReason` VARCHAR(1000) NULL,
    `expectedDeliveryDate` DATE NULL,
    `deliveryWindowStart` VARCHAR(8) NULL,
    `deliveryWindowEnd` VARCHAR(8) NULL,
    `deliveryNote` VARCHAR(1000) NULL,
    `createdById` CHAR(36) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `DeliveryBatch_batchNumber_key`(`batchNumber`),
    INDEX `DeliveryBatch_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DeliveryBatchOrder` (
    `batchId` CHAR(36) NOT NULL,
    `orderId` CHAR(36) NOT NULL,
    `feeAllocated` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (`batchId`, `orderId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DriverApplication` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `fullName` VARCHAR(150) NOT NULL,
    `phone` VARCHAR(32) NOT NULL,
    `vehicleType` VARCHAR(80) NULL,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED') NOT NULL DEFAULT 'PENDING',
    `adminNote` VARCHAR(1000) NULL,
    `reviewedById` CHAR(36) NULL,
    `reviewedAt` DATETIME(6) NULL,
    `currentAddress` TEXT NULL,
    `cnicFrontPath` VARCHAR(512) NULL,
    `cnicBackPath` VARCHAR(512) NULL,
    `vehiclePlateImagePath` VARCHAR(512) NULL,
    `companyName` VARCHAR(150) NULL,
    `currentLat` DECIMAL(10, 7) NULL,
    `currentLng` DECIMAL(10, 7) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `DriverApplication_userId_key`(`userId`),
    INDEX `DriverApplication_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DriverAssignment` (
    `id` CHAR(36) NOT NULL,
    `orderId` CHAR(36) NOT NULL,
    `driverUserId` CHAR(36) NOT NULL,
    `assignedById` CHAR(36) NOT NULL,
    `assignedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `pickedUpAt` DATETIME(6) NULL,
    `deliveredAt` DATETIME(6) NULL,
    `status` ENUM('ASSIGNED', 'PICKED_UP', 'DELIVERED', 'FAILED', 'CANCELLED') NOT NULL DEFAULT 'ASSIGNED',
    `failedReason` ENUM('CUSTOMER_UNAVAILABLE', 'ADDRESS_ISSUE', 'CUSTOMER_REFUSED', 'DELIVERY_FAILED') NULL,
    `failedNote` VARCHAR(1000) NULL,
    `deliveryProofPath` VARCHAR(512) NULL,
    `codCollectedAmount` DECIMAL(12, 2) NULL,
    `codCollectedAt` DATETIME(6) NULL,
    `cashReconciledAmount` DECIMAL(12, 2) NULL,
    `cashReconciledAt` DATETIME(6) NULL,
    `cashReconciledById` CHAR(36) NULL,
    `cashReconciliationNote` VARCHAR(1000) NULL,
    `deliveryBatchId` CHAR(36) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `DriverAssignment_orderId_key`(`orderId`),
    INDEX `DriverAssignment_driverUserId_idx`(`driverUserId`),
    INDEX `DriverAssignment_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DriverEvent` (
    `id` CHAR(36) NOT NULL,
    `assignmentId` CHAR(36) NOT NULL,
    `orderId` CHAR(36) NOT NULL,
    `driverUserId` CHAR(36) NOT NULL,
    `eventType` ENUM('ASSIGNED', 'REASSIGNED', 'PICKED_UP', 'DELIVERED', 'FAILED', 'OTP_VERIFIED', 'PROOF_UPLOADED', 'COD_COLLECTED', 'CASH_RECONCILED') NOT NULL,
    `details` JSON NOT NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `DriverEvent_assignmentId_idx`(`assignmentId`),
    INDEX `DriverEvent_eventType_idx`(`eventType`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CustomerDriverAccess` (
    `userId` CHAR(36) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `enabledById` CHAR(36) NULL,
    `enabledAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    PRIMARY KEY (`userId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DeliveryOtpSecret` (
    `id` CHAR(36) NOT NULL,
    `assignmentId` CHAR(36) NOT NULL,
    `orderId` CHAR(36) NOT NULL,
    `otpHash` CHAR(64) NOT NULL,
    `expiresAt` DATETIME(6) NOT NULL,
    `verifiedAt` DATETIME(6) NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    UNIQUE INDEX `DeliveryOtpSecret_assignmentId_key`(`assignmentId`),
    INDEX `DeliveryOtpSecret_orderId_idx`(`orderId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Case` (
    `id` CHAR(36) NOT NULL,
    `orderId` CHAR(36) NOT NULL,
    `orderItemId` CHAR(36) NULL,
    `buyerId` CHAR(36) NOT NULL,
    `sellerId` CHAR(36) NULL,
    `caseKind` ENUM('RETURN', 'REFUND', 'COMPLAINT', 'DAMAGED', 'WRONG_ITEM') NOT NULL,
    `status` ENUM('OPEN', 'SELLER_RESPONDED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'RESOLVED') NOT NULL DEFAULT 'OPEN',
    `reason` VARCHAR(2000) NOT NULL,
    `evidence` JSON NOT NULL,
    `sellerResponse` VARCHAR(2000) NULL,
    `adminDecision` VARCHAR(2000) NULL,
    `decidedById` CHAR(36) NULL,
    `decidedAt` DATETIME(6) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `Case_orderId_idx`(`orderId`),
    INDEX `Case_sellerId_idx`(`sellerId`),
    INDEX `Case_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RefundRecord` (
    `id` CHAR(36) NOT NULL,
    `caseId` CHAR(36) NULL,
    `orderId` CHAR(36) NOT NULL,
    `orderItemId` CHAR(36) NULL,
    `buyerId` CHAR(36) NOT NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'PKR',
    `method` ENUM('CASH', 'BANK_TRANSFER', 'WALLET', 'CARD_GATEWAY', 'OTHER') NOT NULL,
    `status` ENUM('PENDING', 'COMPLETED', 'FAILED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `reference` VARCHAR(200) NULL,
    `adminNote` VARCHAR(2000) NOT NULL,
    `createdById` CHAR(36) NOT NULL,
    `completedById` CHAR(36) NULL,
    `completedAt` DATETIME(6) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `RefundRecord_orderId_idx`(`orderId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SettlementBatch` (
    `id` CHAR(36) NOT NULL,
    `sellerId` CHAR(36) NOT NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'PKR',
    `method` ENUM('CASH', 'BANK_TRANSFER', 'WALLET', 'OTHER') NOT NULL,
    `reference` VARCHAR(200) NULL,
    `adminNote` VARCHAR(2000) NOT NULL,
    `status` ENUM('PAID', 'REVERSED') NOT NULL DEFAULT 'PAID',
    `createdById` CHAR(36) NOT NULL,
    `paidAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `SettlementBatch_sellerId_idx`(`sellerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SettlementItem` (
    `id` CHAR(36) NOT NULL,
    `batchId` CHAR(36) NOT NULL,
    `sellerId` CHAR(36) NOT NULL,
    `orderItemId` CHAR(36) NOT NULL,
    `orderId` CHAR(36) NOT NULL,
    `productNameSnapshot` VARCHAR(240) NOT NULL,
    `quantity` INTEGER NOT NULL,
    `grossAmount` DECIMAL(12, 2) NOT NULL,
    `commissionAmount` DECIMAL(12, 2) NOT NULL,
    `payoutAmount` DECIMAL(12, 2) NOT NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    UNIQUE INDEX `SettlementItem_orderItemId_key`(`orderItemId`),
    INDEX `SettlementItem_batchId_idx`(`batchId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Promotion` (
    `id` CHAR(36) NOT NULL,
    `title` VARCHAR(240) NOT NULL,
    `description` TEXT NULL,
    `bannerImageUrl` VARCHAR(512) NULL,
    `bannerImages` JSON NOT NULL,
    `ctaText` VARCHAR(120) NULL,
    `ctaDestination` VARCHAR(512) NULL,
    `isPlatformWide` BOOLEAN NOT NULL DEFAULT true,
    `sellerId` CHAR(36) NULL,
    `status` ENUM('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'HIDDEN', 'ARCHIVED') NOT NULL DEFAULT 'APPROVED',
    `rejectionReason` VARCHAR(1000) NULL,
    `reviewedById` CHAR(36) NULL,
    `reviewedAt` DATETIME(6) NULL,
    `displayPosition` ENUM('HERO_BANNER', 'TOP_PROMO', 'CATEGORY_FEATURE', 'PRODUCT_STRIP', 'OFFER_SECTION', 'SELLER_BANNER', 'SHOP_TOP', 'SHOP_BEFORE_PRODUCTS', 'SHOP_AFTER_PRODUCTS', 'APP_DOWNLOAD_BANNER') NULL,
    `priority` INTEGER NOT NULL DEFAULT 0,
    `couponCode` VARCHAR(80) NULL,
    `discountPercent` DECIMAL(5, 2) NULL,
    `startDate` DATETIME(6) NULL,
    `endDate` DATETIME(6) NULL,
    `targetPlatform` ENUM('WEBSITE', 'ANDROID', 'BOTH') NOT NULL DEFAULT 'BOTH',
    `campaignType` ENUM('BANNER', 'POPUP') NOT NULL DEFAULT 'BANNER',
    `showOnLaunch` BOOLEAN NOT NULL DEFAULT false,
    `startsAt` DATETIME(6) NULL,
    `endsAt` DATETIME(6) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `Promotion_status_idx`(`status`),
    INDEX `Promotion_displayPosition_idx`(`displayPosition`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `HomepageHero` (
    `id` CHAR(36) NOT NULL,
    `title` VARCHAR(240) NOT NULL,
    `subtitle` VARCHAR(500) NULL,
    `ctaText` VARCHAR(120) NULL,
    `ctaDestination` VARCHAR(512) NULL,
    `imageUrl` VARCHAR(512) NOT NULL,
    `mobileImageUrl` VARCHAR(512) NULL,
    `imageAltText` VARCHAR(300) NULL,
    `status` ENUM('DRAFT', 'PUBLISHED', 'ARCHIVED') NOT NULL DEFAULT 'PUBLISHED',
    `displayOrder` INTEGER NOT NULL DEFAULT 0,
    `startDate` DATETIME(6) NULL,
    `endDate` DATETIME(6) NULL,
    `createdById` CHAR(36) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `HomepageHero_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProductCampaign` (
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `campaignType` ENUM('FLASH_SALE', 'BOGO', 'BUNDLE', 'SEASONAL', 'CUSTOM') NOT NULL,
    `status` ENUM('DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
    `displayTitle` VARCHAR(120) NOT NULL,
    `description` TEXT NULL,
    `discountPercent` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    `buyQuantity` INTEGER NOT NULL DEFAULT 1,
    `getQuantity` INTEGER NOT NULL DEFAULT 1,
    `bundlePrice` DECIMAL(12, 2) NULL,
    `startsAt` DATETIME(6) NULL,
    `endsAt` DATETIME(6) NULL,
    `createdById` CHAR(36) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `ProductCampaign_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProductCampaignItem` (
    `campaignId` CHAR(36) NOT NULL,
    `productId` CHAR(36) NOT NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (`campaignId`, `productId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `NewsletterSubscriber` (
    `id` CHAR(36) NOT NULL,
    `email` VARCHAR(254) NOT NULL,
    `source` VARCHAR(80) NOT NULL DEFAULT 'storefront',
    `subscribedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `unsubscribedAt` DATETIME(6) NULL,

    UNIQUE INDEX `NewsletterSubscriber_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SupportTicket` (
    `id` CHAR(36) NOT NULL,
    `kind` ENUM('CUSTOMER', 'SELLER') NOT NULL,
    `requesterId` CHAR(36) NOT NULL,
    `sellerId` CHAR(36) NULL,
    `requesterName` VARCHAR(120) NOT NULL,
    `requesterEmail` VARCHAR(254) NOT NULL,
    `subject` VARCHAR(180) NOT NULL,
    `message` VARCHAR(4000) NOT NULL,
    `status` ENUM('OPEN', 'IN_PROGRESS', 'RESOLVED') NOT NULL DEFAULT 'OPEN',
    `adminResponse` VARCHAR(4000) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `SupportTicket_kind_idx`(`kind`),
    INDEX `SupportTicket_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SupportMessage` (
    `id` CHAR(36) NOT NULL,
    `ticketId` CHAR(36) NOT NULL,
    `senderId` CHAR(36) NOT NULL,
    `senderRole` ENUM('CUSTOMER', 'VENDOR', 'ADMIN') NOT NULL,
    `message` VARCHAR(4000) NOT NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `SupportMessage_ticketId_idx`(`ticketId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Notification` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `kind` ENUM('STORE', 'ACCOUNT', 'ORDER', 'SYSTEM') NOT NULL DEFAULT 'STORE',
    `title` VARCHAR(180) NOT NULL,
    `body` VARCHAR(2000) NOT NULL DEFAULT '',
    `relatedOrderId` CHAR(36) NULL,
    `readAt` DATETIME(6) NULL,
    `audience` ENUM('CUSTOMER', 'VENDOR', 'ADMIN', 'DRIVER') NOT NULL DEFAULT 'CUSTOMER',
    `imageUrl` VARCHAR(512) NULL,
    `linkUrl` VARCHAR(512) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `Notification_userId_readAt_idx`(`userId`, `readAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PushToken` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `token` VARCHAR(512) NOT NULL,
    `platform` ENUM('WEB', 'ANDROID') NOT NULL,
    `deviceLabel` VARCHAR(120) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `PushToken_token_key`(`token`),
    INDEX `PushToken_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `NotificationOutbox` (
    `id` CHAR(36) NOT NULL,
    `channel` ENUM('EMAIL', 'PUSH') NOT NULL,
    `dedupeKey` VARCHAR(500) NOT NULL,
    `recipientUserId` CHAR(36) NULL,
    `recipientEmail` VARCHAR(254) NULL,
    `subject` VARCHAR(200) NULL,
    `payload` JSON NOT NULL,
    `status` ENUM('PENDING', 'PROCESSING', 'SENT', 'FAILED', 'DEAD_LETTER') NOT NULL DEFAULT 'PENDING',
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `nextAttemptAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `sentAt` DATETIME(6) NULL,
    `lastError` VARCHAR(1000) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `NotificationOutbox_dedupeKey_key`(`dedupeKey`),
    INDEX `NotificationOutbox_status_nextAttemptAt_idx`(`status`, `nextAttemptAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AuditLog` (
    `id` CHAR(36) NOT NULL,
    `actorId` CHAR(36) NULL,
    `action` ENUM('INSERT', 'UPDATE', 'DELETE', 'LOGIN', 'MFA', 'VIEW_VENDOR_DOCUMENT', 'SUSPEND', 'RESTORE', 'REFUND', 'SETTLEMENT') NOT NULL,
    `entity` VARCHAR(80) NOT NULL,
    `entityId` CHAR(36) NULL,
    `details` JSON NOT NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `AuditLog_entity_entityId_idx`(`entity`, `entityId`),
    INDEX `AuditLog_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `StorageObject` (
    `id` CHAR(36) NOT NULL,
    `bucket` VARCHAR(80) NOT NULL,
    `storageKey` VARCHAR(512) NOT NULL,
    `publicUrl` VARCHAR(512) NULL,
    `ownerUserId` CHAR(36) NULL,
    `ownerType` VARCHAR(60) NULL,
    `checksum` CHAR(64) NULL,
    `mimeType` VARCHAR(80) NULL,
    `sizeBytes` BIGINT NULL,
    `status` ENUM('ACTIVE', 'ORPHANED', 'PENDING_DELETE', 'DELETED') NOT NULL DEFAULT 'ACTIVE',
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `StorageObject_storageKey_key`(`storageKey`),
    INDEX `StorageObject_bucket_idx`(`bucket`),
    INDEX `StorageObject_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `StorageCleanupJob` (
    `id` CHAR(36) NOT NULL,
    `objectId` CHAR(36) NOT NULL,
    `status` ENUM('PENDING', 'PROCESSING', 'FAILED', 'COMPLETED') NOT NULL DEFAULT 'PENDING',
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `lastError` VARCHAR(1000) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,
    `completedAt` DATETIME(6) NULL,

    INDEX `StorageCleanupJob_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AppSetting` (
    `id` CHAR(36) NOT NULL,
    `key` VARCHAR(120) NOT NULL,
    `value` JSON NOT NULL,
    `updatedById` CHAR(36) NULL,
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `AppSetting_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `User` ADD CONSTRAINT `User_suspendedById_fkey` FOREIGN KEY (`suspendedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `UserRole` ADD CONSTRAINT `UserRole_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `UserRole` ADD CONSTRAINT `UserRole_assignedById_fkey` FOREIGN KEY (`assignedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RefreshToken` ADD CONSTRAINT `RefreshToken_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MfaFactor` ADD CONSTRAINT `MfaFactor_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AuthChallenge` ADD CONSTRAINT `AuthChallenge_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Address` ADD CONSTRAINT `Address_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Category` ADD CONSTRAINT `Category_parentId_fkey` FOREIGN KEY (`parentId`) REFERENCES `Category`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SellerProfile` ADD CONSTRAINT `SellerProfile_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SellerProfile` ADD CONSTRAINT `SellerProfile_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SellerProfile` ADD CONSTRAINT `SellerProfile_vendorLockedById_fkey` FOREIGN KEY (`vendorLockedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Product` ADD CONSTRAINT `Product_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `Category`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Product` ADD CONSTRAINT `Product_sellerId_fkey` FOREIGN KEY (`sellerId`) REFERENCES `SellerProfile`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Product` ADD CONSTRAINT `Product_moderatedById_fkey` FOREIGN KEY (`moderatedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductMedia` ADD CONSTRAINT `ProductMedia_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductVariant` ADD CONSTRAINT `ProductVariant_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Inventory` ADD CONSTRAINT `Inventory_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Inventory` ADD CONSTRAINT `Inventory_variantId_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `InventoryMovement` ADD CONSTRAINT `InventoryMovement_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `InventoryMovement` ADD CONSTRAINT `InventoryMovement_variantId_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `InventoryMovement` ADD CONSTRAINT `InventoryMovement_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Review` ADD CONSTRAINT `Review_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Review` ADD CONSTRAINT `Review_sellerId_fkey` FOREIGN KEY (`sellerId`) REFERENCES `SellerProfile`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Review` ADD CONSTRAINT `Review_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Review` ADD CONSTRAINT `Review_buyerId_fkey` FOREIGN KEY (`buyerId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductDeletionRequest` ADD CONSTRAINT `ProductDeletionRequest_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductDeletionRequest` ADD CONSTRAINT `ProductDeletionRequest_sellerId_fkey` FOREIGN KEY (`sellerId`) REFERENCES `SellerProfile`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductDeletionRequest` ADD CONSTRAINT `ProductDeletionRequest_requestedById_fkey` FOREIGN KEY (`requestedById`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductDeletionRequest` ADD CONSTRAINT `ProductDeletionRequest_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CartItem` ADD CONSTRAINT `CartItem_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CartItem` ADD CONSTRAINT `CartItem_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CartItem` ADD CONSTRAINT `CartItem_variantId_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WishlistItem` ADD CONSTRAINT `WishlistItem_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WishlistItem` ADD CONSTRAINT `WishlistItem_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WishlistItem` ADD CONSTRAINT `WishlistItem_variantId_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Order` ADD CONSTRAINT `Order_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Order` ADD CONSTRAINT `Order_confirmedById_fkey` FOREIGN KEY (`confirmedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Order` ADD CONSTRAINT `Order_deliveryTimingConfirmedById_fkey` FOREIGN KEY (`deliveryTimingConfirmedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderItem` ADD CONSTRAINT `OrderItem_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderItem` ADD CONSTRAINT `OrderItem_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderItem` ADD CONSTRAINT `OrderItem_variantId_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderItem` ADD CONSTRAINT `OrderItem_sellerId_fkey` FOREIGN KEY (`sellerId`) REFERENCES `SellerProfile`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderItem` ADD CONSTRAINT `OrderItem_deliveryBatchId_fkey` FOREIGN KEY (`deliveryBatchId`) REFERENCES `DeliveryBatch`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PaymentTransaction` ADD CONSTRAINT `PaymentTransaction_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AdminOrderNote` ADD CONSTRAINT `AdminOrderNote_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AdminOrderNote` ADD CONSTRAINT `AdminOrderNote_createdBy_fkey` FOREIGN KEY (`createdBy`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderCancellationRequest` ADD CONSTRAINT `OrderCancellationRequest_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderCancellationRequest` ADD CONSTRAINT `OrderCancellationRequest_orderItemId_fkey` FOREIGN KEY (`orderItemId`) REFERENCES `OrderItem`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderCancellationRequest` ADD CONSTRAINT `OrderCancellationRequest_requestedBy_fkey` FOREIGN KEY (`requestedBy`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderCancellationRequest` ADD CONSTRAINT `OrderCancellationRequest_decisionById_fkey` FOREIGN KEY (`decisionById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VendorPickup` ADD CONSTRAINT `VendorPickup_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VendorPickup` ADD CONSTRAINT `VendorPickup_sellerId_fkey` FOREIGN KEY (`sellerId`) REFERENCES `SellerProfile`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DeliveryBatch` ADD CONSTRAINT `DeliveryBatch_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DeliveryBatch` ADD CONSTRAINT `DeliveryBatch_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DeliveryBatchOrder` ADD CONSTRAINT `DeliveryBatchOrder_batchId_fkey` FOREIGN KEY (`batchId`) REFERENCES `DeliveryBatch`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DeliveryBatchOrder` ADD CONSTRAINT `DeliveryBatchOrder_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DriverApplication` ADD CONSTRAINT `DriverApplication_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DriverApplication` ADD CONSTRAINT `DriverApplication_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DriverAssignment` ADD CONSTRAINT `DriverAssignment_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DriverAssignment` ADD CONSTRAINT `DriverAssignment_driverUserId_fkey` FOREIGN KEY (`driverUserId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DriverAssignment` ADD CONSTRAINT `DriverAssignment_assignedById_fkey` FOREIGN KEY (`assignedById`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DriverAssignment` ADD CONSTRAINT `DriverAssignment_cashReconciledById_fkey` FOREIGN KEY (`cashReconciledById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DriverAssignment` ADD CONSTRAINT `DriverAssignment_deliveryBatchId_fkey` FOREIGN KEY (`deliveryBatchId`) REFERENCES `DeliveryBatch`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DriverEvent` ADD CONSTRAINT `DriverEvent_assignmentId_fkey` FOREIGN KEY (`assignmentId`) REFERENCES `DriverAssignment`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DriverEvent` ADD CONSTRAINT `DriverEvent_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DriverEvent` ADD CONSTRAINT `DriverEvent_driverUserId_fkey` FOREIGN KEY (`driverUserId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerDriverAccess` ADD CONSTRAINT `CustomerDriverAccess_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerDriverAccess` ADD CONSTRAINT `CustomerDriverAccess_enabledById_fkey` FOREIGN KEY (`enabledById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DeliveryOtpSecret` ADD CONSTRAINT `DeliveryOtpSecret_assignmentId_fkey` FOREIGN KEY (`assignmentId`) REFERENCES `DriverAssignment`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DeliveryOtpSecret` ADD CONSTRAINT `DeliveryOtpSecret_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Case` ADD CONSTRAINT `Case_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Case` ADD CONSTRAINT `Case_orderItemId_fkey` FOREIGN KEY (`orderItemId`) REFERENCES `OrderItem`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Case` ADD CONSTRAINT `Case_buyerId_fkey` FOREIGN KEY (`buyerId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Case` ADD CONSTRAINT `Case_sellerId_fkey` FOREIGN KEY (`sellerId`) REFERENCES `SellerProfile`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Case` ADD CONSTRAINT `Case_decidedById_fkey` FOREIGN KEY (`decidedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RefundRecord` ADD CONSTRAINT `RefundRecord_caseId_fkey` FOREIGN KEY (`caseId`) REFERENCES `Case`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RefundRecord` ADD CONSTRAINT `RefundRecord_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RefundRecord` ADD CONSTRAINT `RefundRecord_orderItemId_fkey` FOREIGN KEY (`orderItemId`) REFERENCES `OrderItem`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RefundRecord` ADD CONSTRAINT `RefundRecord_buyerId_fkey` FOREIGN KEY (`buyerId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RefundRecord` ADD CONSTRAINT `RefundRecord_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RefundRecord` ADD CONSTRAINT `RefundRecord_completedById_fkey` FOREIGN KEY (`completedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SettlementBatch` ADD CONSTRAINT `SettlementBatch_sellerId_fkey` FOREIGN KEY (`sellerId`) REFERENCES `SellerProfile`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SettlementBatch` ADD CONSTRAINT `SettlementBatch_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SettlementItem` ADD CONSTRAINT `SettlementItem_batchId_fkey` FOREIGN KEY (`batchId`) REFERENCES `SettlementBatch`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SettlementItem` ADD CONSTRAINT `SettlementItem_sellerId_fkey` FOREIGN KEY (`sellerId`) REFERENCES `SellerProfile`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SettlementItem` ADD CONSTRAINT `SettlementItem_orderItemId_fkey` FOREIGN KEY (`orderItemId`) REFERENCES `OrderItem`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SettlementItem` ADD CONSTRAINT `SettlementItem_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Promotion` ADD CONSTRAINT `Promotion_sellerId_fkey` FOREIGN KEY (`sellerId`) REFERENCES `SellerProfile`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Promotion` ADD CONSTRAINT `Promotion_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `HomepageHero` ADD CONSTRAINT `HomepageHero_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductCampaign` ADD CONSTRAINT `ProductCampaign_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductCampaignItem` ADD CONSTRAINT `ProductCampaignItem_campaignId_fkey` FOREIGN KEY (`campaignId`) REFERENCES `ProductCampaign`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductCampaignItem` ADD CONSTRAINT `ProductCampaignItem_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupportTicket` ADD CONSTRAINT `SupportTicket_requesterId_fkey` FOREIGN KEY (`requesterId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupportTicket` ADD CONSTRAINT `SupportTicket_sellerId_fkey` FOREIGN KEY (`sellerId`) REFERENCES `SellerProfile`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupportMessage` ADD CONSTRAINT `SupportMessage_ticketId_fkey` FOREIGN KEY (`ticketId`) REFERENCES `SupportTicket`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupportMessage` ADD CONSTRAINT `SupportMessage_senderId_fkey` FOREIGN KEY (`senderId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Notification` ADD CONSTRAINT `Notification_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Notification` ADD CONSTRAINT `Notification_relatedOrderId_fkey` FOREIGN KEY (`relatedOrderId`) REFERENCES `Order`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PushToken` ADD CONSTRAINT `PushToken_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `NotificationOutbox` ADD CONSTRAINT `NotificationOutbox_recipientUserId_fkey` FOREIGN KEY (`recipientUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AuditLog` ADD CONSTRAINT `AuditLog_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StorageObject` ADD CONSTRAINT `StorageObject_ownerUserId_fkey` FOREIGN KEY (`ownerUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StorageCleanupJob` ADD CONSTRAINT `StorageCleanupJob_objectId_fkey` FOREIGN KEY (`objectId`) REFERENCES `StorageObject`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AppSetting` ADD CONSTRAINT `AppSetting_updatedById_fkey` FOREIGN KEY (`updatedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
