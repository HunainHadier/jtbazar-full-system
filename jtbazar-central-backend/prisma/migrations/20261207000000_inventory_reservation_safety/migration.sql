ALTER TABLE `Inventory`
  ADD COLUMN `reservedQuantity` INTEGER NOT NULL DEFAULT 0;

-- Recover reservations already recorded by the previous quantity-decrement model.
-- Active manual reservations are included only when manualStockReserved is true.
UPDATE `Inventory` AS i
SET i.`reservedQuantity` = GREATEST(
  COALESCE(
    (
      SELECT SUM(oi.`quantity` - oi.`cancelledQuantity`)
      FROM `OrderItem` oi
      JOIN `Suborder` s ON s.`id` = oi.`suborderId`
      JOIN `Order` o ON o.`id` = oi.`orderId`
      WHERE oi.`productId` = i.`productId`
        AND ((oi.`variantId` = i.`variantId`) OR (oi.`variantId` IS NULL AND i.`variantId` IS NULL))
        AND oi.`cancelledQuantity` < oi.`quantity`
        AND oi.`vendorFulfillmentStatus` NOT IN ('CANCELLED', 'DELIVERED', 'FAILED', 'RETURNED')
        AND s.`fulfillmentStatus` NOT IN ('CANCELLED', 'DELIVERED', 'FAILED', 'RETURNED')
        AND (o.`source` <> 'MANUAL' OR o.`manualStockReserved` = TRUE)
    ),
    0
  ),
  0
);

UPDATE `Inventory`
SET `quantity` = `quantity` + `reservedQuantity`;
