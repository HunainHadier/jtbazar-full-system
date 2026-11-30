ALTER TABLE `VendorBannerRequest` DROP FOREIGN KEY `VendorBannerRequest_sellerId_fkey`;
ALTER TABLE `VendorBannerRequest`
  ADD CONSTRAINT `VendorBannerRequest_sellerId_fkey`
  FOREIGN KEY (`sellerId`) REFERENCES `SellerProfile`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
