-- Corrective follow-up to 20261130150000_order_management_lifecycle.
-- The lifecycle service writes READY_FOR_DISPATCH, OUT_FOR_DELIVERY, FAILED,
-- RETURNED and PARTIALLY_CANCELLED item statuses; extend the MySQL enum while
-- preserving every existing value and row. Additive and data-preserving.
ALTER TABLE `OrderItem`
    MODIFY `vendorFulfillmentStatus` ENUM(
        'PENDING', 'ACCEPTED', 'PROCESSING', 'READY_FOR_DISPATCH',
        'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED',
        'RETURNED', 'CANCELLED', 'PARTIALLY_CANCELLED'
    ) NOT NULL DEFAULT 'PENDING';
