-- Add a non-null dedupe key so MySQL enforces one cart/wishlist row per
-- product + variant, including the nullable base-product variant.
ALTER TABLE `CartItem` ADD COLUMN `variantKey` VARCHAR(36) NOT NULL DEFAULT '';
UPDATE `CartItem` SET `variantKey` = COALESCE(`variantId`, '');
ALTER TABLE `CartItem` ADD CONSTRAINT `CartItem_userId_productId_variantKey_key` UNIQUE (`userId`, `productId`, `variantKey`);
ALTER TABLE `CartItem` ADD INDEX `CartItem_userId_variantKey_idx` (`userId`, `variantKey`);

ALTER TABLE `WishlistItem` ADD COLUMN `variantKey` VARCHAR(36) NOT NULL DEFAULT '';
UPDATE `WishlistItem` SET `variantKey` = COALESCE(`variantId`, '');
ALTER TABLE `WishlistItem` ADD CONSTRAINT `WishlistItem_userId_productId_variantKey_key` UNIQUE (`userId`, `productId`, `variantKey`);
ALTER TABLE `WishlistItem` ADD INDEX `WishlistItem_userId_variantKey_idx` (`userId`, `variantKey`);
