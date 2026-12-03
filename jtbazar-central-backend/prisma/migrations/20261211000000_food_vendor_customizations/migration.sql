ALTER TABLE `Category`
  ADD COLUMN `businessScope` VARCHAR(16) NOT NULL DEFAULT 'ECOMMERCE';

UPDATE `Category` SET `businessScope` = 'FOOD' WHERE `isFoodCategory` = 1;

ALTER TABLE `SellerProfile`
  ADD COLUMN `foodProfile` JSON NOT NULL DEFAULT (JSON_OBJECT());

ALTER TABLE `CartItem`
  ADD COLUMN `foodConfiguration` JSON NOT NULL DEFAULT (JSON_OBJECT()),
  ADD COLUMN `configurationKey` VARCHAR(500) NOT NULL DEFAULT '';

ALTER TABLE `CartItem`
  DROP INDEX `CartItem_userId_productId_variantId_key`,
  DROP INDEX `CartItem_userId_productId_variantKey_key`,
  ADD UNIQUE INDEX `CartItem_userId_productId_variantKey_configurationKey_key`
    (`userId`, `productId`, `variantKey`, `configurationKey`);
