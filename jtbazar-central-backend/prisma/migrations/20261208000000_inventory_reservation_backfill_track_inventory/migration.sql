-- Correct reservation recovery for inventories whose Product.trackInventory is false.
-- Rebuild reserved quantities exactly once from active, tracked orders.
UPDATE `Inventory`
SET `reservedQuantity` = 0;

UPDATE `Inventory` AS i
JOIN `Product` p ON p.`id` = i.`productId`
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
)
WHERE p.`trackInventory` = TRUE;
