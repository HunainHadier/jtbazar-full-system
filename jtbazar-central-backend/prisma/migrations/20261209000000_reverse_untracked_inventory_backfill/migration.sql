ALTER TABLE `Inventory`
  ADD COLUMN `reservationBackfillCorrected` BOOLEAN NOT NULL DEFAULT FALSE;

-- Reverse only the quantity that the 20261207000000 backfill incorrectly added
-- to non-tracked products. The marker prevents this subtraction on later retries.
UPDATE `Inventory` AS i
JOIN `Product` p ON p.`id` = i.`productId`
LEFT JOIN (
  SELECT
    oi.`productId`,
    oi.`variantId`,
    SUM(oi.`quantity` - oi.`cancelledQuantity`) AS `incorrectReservation`
  FROM `OrderItem` oi
  JOIN `Suborder` s ON s.`id` = oi.`suborderId`
  JOIN `Order` o ON o.`id` = oi.`orderId`
  WHERE oi.`cancelledQuantity` < oi.`quantity`
    AND oi.`vendorFulfillmentStatus` NOT IN ('CANCELLED', 'DELIVERED', 'FAILED', 'RETURNED')
    AND s.`fulfillmentStatus` NOT IN ('CANCELLED', 'DELIVERED', 'FAILED', 'RETURNED')
    AND (o.`source` <> 'MANUAL' OR o.`manualStockReserved` = TRUE)
  GROUP BY oi.`productId`, oi.`variantId`
) AS r
  ON r.`productId` = i.`productId`
  AND ((r.`variantId` = i.`variantId`) OR (r.`variantId` IS NULL AND i.`variantId` IS NULL))
SET
  i.`quantity` = GREATEST(i.`quantity` - COALESCE(r.`incorrectReservation`, 0), 0),
  i.`reservedQuantity` = 0,
  i.`reservationBackfillCorrected` = TRUE
WHERE p.`trackInventory` = FALSE
  AND i.`reservationBackfillCorrected` = FALSE;
