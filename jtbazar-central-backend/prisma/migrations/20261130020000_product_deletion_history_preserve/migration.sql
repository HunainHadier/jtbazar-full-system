-- Preserve product deletion-request history after a product is permanently removed.
ALTER TABLE `ProductDeletionRequest` DROP FOREIGN KEY `ProductDeletionRequest_productId_fkey`;
ALTER TABLE `ProductDeletionRequest` MODIFY `productId` CHAR(36) NULL;
ALTER TABLE `ProductDeletionRequest` ADD CONSTRAINT `ProductDeletionRequest_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
