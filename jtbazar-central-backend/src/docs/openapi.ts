const vendorApiPaths = {
  '/vendor/me': {
    get: { tags: ['Vendor'], summary: 'Read vendor session, seller status and suspension state', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Vendor session' } } },
  },
  '/vendor/overview': {
    get: { tags: ['Vendor'], summary: 'Read bounded shop overview counters', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Overview' }, '403': { description: 'Approved seller required' } } },
  },
  '/vendor/categories': {
    get: { tags: ['Vendor'], summary: 'List active categories for product editing', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Categories' } } },
  },
  '/vendor/commission-preview': {
    get: { tags: ['Vendor'], summary: 'Read the server-derived commission rate', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Commission rate' } } },
  },
  '/vendor/products': {
    get: { tags: ['Vendor'], summary: 'List own products', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Products' } } },
    post: { tags: ['Vendor'], summary: 'Create a product with server-derived commission', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Product created' }, '409': { description: 'Slug already used' } } },
  },
  '/vendor/products/{id}': {
    patch: { tags: ['Vendor'], summary: 'Update one own product', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Product updated' }, '404': { description: 'Not found' } } },
  },
  '/vendor/products/{id}/visibility': {
    post: { tags: ['Vendor'], summary: 'Show or hide one own product', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Visibility updated' } } },
  },
  '/vendor/products/{id}/daily-availability': {
    patch: { tags: ['Vendor'], summary: 'Set daily availability for one own product', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Availability updated' } } },
  },
  '/vendor/products/{id}/food-details': {
    patch: { tags: ['Vendor'], summary: 'Set food selling details with server-derived price', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Food details updated' } } },
  },
  '/vendor/products/{id}/finalize': {
    post: { tags: ['Vendor'], summary: 'Submit one own product for publication', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Submission accepted' } } },
  },
  '/vendor/products/{id}/deletion-request': {
    post: { tags: ['Vendor'], summary: 'Request removal of one own product', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Request created' } } },
  },
  '/vendor/deletion-requests': {
    get: { tags: ['Vendor'], summary: 'List own product deletion requests', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Requests' } } },
  },
  '/vendor/products/{id}/variants': {
    get: { tags: ['Vendor'], summary: 'List variants and stock for one own product', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Variants' } } },
    put: { tags: ['Vendor'], summary: 'Replace variants and stock in one transaction', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Variants saved' } } },
  },
  '/vendor/products/{id}/images': {
    get: { tags: ['Vendor'], summary: 'List product images', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Images' } } },
    post: { tags: ['Vendor'], summary: 'Upload one product image to local storage', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Image uploaded' } } },
  },
  '/vendor/images/{id}': {
    delete: { tags: ['Vendor'], summary: 'Delete one own product image', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Deleted' } } },
  },
  '/vendor/images/sort': {
    patch: { tags: ['Vendor'], summary: 'Reorder own product images', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Order updated' } } },
  },
  '/vendor/inventory': {
    get: { tags: ['Vendor'], summary: 'List own inventory with bounded pagination', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Inventory' } } },
  },
  '/vendor/inventory/set': {
    post: { tags: ['Vendor'], summary: 'Set stock for one own product or variant', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Stock updated' } } },
  },
  '/vendor/inventory/bulk': {
    post: { tags: ['Vendor'], summary: 'Set up to 100 own stock records with a reason', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Stock updated' } } },
  },
  '/vendor/inventory/adjust': {
    post: { tags: ['Vendor'], summary: 'Adjust one own inventory record', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Stock adjusted' } } },
  },
  '/vendor/inventory/movements': {
    get: { tags: ['Vendor'], summary: 'List own inventory movements', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Movements' } } },
  },
  '/vendor/orders': {
    get: { tags: ['Vendor'], summary: 'List own seller order items, maximum 12 distinct orders per page', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Order items grouped by order' } } },
  },
  '/vendor/orders/pickup-statuses': {
    get: { tags: ['Vendor'], summary: 'Read pickup status for up to 100 own orders', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Pickup statuses' } } },
  },
  '/vendor/orders/{id}/ready': {
    post: { tags: ['Vendor'], summary: 'Mark one own order ready for pickup', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Pickup ready' }, '400': { description: 'Vendor product must be collected by JTBazar before it can be scheduled for customer delivery.' } } },
  },
  '/vendor/cases': {
    get: { tags: ['Vendor'], summary: 'List own seller cases', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Cases' } } },
  },
  '/vendor/cases/{id}/reply': {
    post: { tags: ['Vendor'], summary: 'Reply to one own seller case', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Reply saved' } } },
  },
  '/vendor/case-evidence-url': {
    get: { tags: ['Vendor'], summary: 'Create a signed evidence link for an own case', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Signed URL' }, '403': { description: 'Forbidden path' } } },
  },
  '/vendor/promotions': {
    get: { tags: ['Vendor'], summary: 'List own shop-only promotions', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Promotions' } } },
    post: { tags: ['Vendor'], summary: 'Create a shop-only promotion for review', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Promotion submitted' } } },
  },
  '/vendor/promotions/{id}': {
    patch: { tags: ['Vendor'], summary: 'Update one own shop promotion for review', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Promotion submitted' } } },
    delete: { tags: ['Vendor'], summary: 'Delete one own shop promotion and its images', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Deleted' } } },
  },
  '/vendor/reviews': {
    get: { tags: ['Vendor'], summary: 'List approved shop and product reviews', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Reviews' } } },
  },
  '/vendor/support/tickets': {
    get: { tags: ['Vendor'], summary: 'List own seller support tickets', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Tickets' } } },
    post: { tags: ['Vendor'], summary: 'Create a seller support ticket and outbox event', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Ticket created' } } },
  },
  '/vendor/support/tickets/{id}/messages': {
    get: { tags: ['Vendor'], summary: 'List own seller ticket messages', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Messages' } } },
    post: { tags: ['Vendor'], summary: 'Reply to one own seller ticket', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Message created' } } },
  },
  '/vendor/shop': {
    patch: { tags: ['Vendor'], summary: 'Update own shop settings', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Shop updated' } } },
  },
  '/vendor/uploads': {
    post: { tags: ['Vendor'], summary: 'Upload a caller-owned image or document to local storage', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Uploaded' } } },
    delete: { tags: ['Vendor'], summary: 'Delete a caller-owned upload', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Deleted' } } },
  },
  '/vendor/file-url': {
    get: { tags: ['Vendor'], summary: 'Create a short-lived signed vendor file link', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Signed URL' } } },
  },
} as const;

const adminApiPaths = {
  '/admin/overview': { get: adminRead('Dashboard overview counters') },
  '/admin/finance-summary': { get: adminRead('Bounded finance summary') },
  '/admin/reports/export': { get: adminRead('Bounded report rows for CSV export') },
  '/admin/products': { get: adminRead('Paged products'), post: adminWrite('Create a platform product') },
  '/admin/products/{id}': { get: adminRead('Product editor payload'), patch: adminWrite('Edit a product'), delete: adminWrite('Delete a product') },
  '/admin/products/{id}/status': { patch: adminWrite('Change publication status') },
  '/admin/products/{id}/moderation': { patch: adminWrite('Approve, reject, hide or archive a product') },
  '/admin/products/{id}/variants': { put: adminWrite('Replace product variants') },
  '/admin/products/variants/{id}': { delete: adminWrite('Delete a variant') },
  '/admin/products/{id}/images': { post: adminWrite('Upload a product image') },
  '/admin/products/images/{id}': { delete: adminWrite('Delete a product image') },
  '/admin/products/images/sort': { patch: adminWrite('Reorder product images') },
  '/admin/products/{id}/inventory': { post: adminWrite('Set stock with movement history') },
  '/admin/products/{id}/track-inventory': { patch: adminWrite('Toggle inventory tracking') },
  '/admin/products/hot-deal-options': { get: adminRead('Platform product options for hot deals') },
  '/admin/products/hot-deal': { patch: adminWrite('Apply or remove bulk hot-deal discount') },
  '/admin/product-deletion-requests': { get: adminRead('Product deletion queue') },
  '/admin/product-deletion-requests/{id}/review': { patch: adminWrite('Approve or reject a deletion request') },
  '/admin/categories': { get: adminRead('Paged categories'), post: adminWrite('Create a category') },
  '/admin/categories/{id}': { patch: adminWrite('Edit a category') },
  '/admin/heroes': { get: adminRead('Paged homepage heroes'), post: adminWrite('Create a hero') },
  '/admin/heroes/{id}': { patch: adminWrite('Edit a hero'), delete: adminWrite('Delete a hero') },
  '/admin/promotions': { get: adminRead('Paged platform or vendor promotions'), post: adminWrite('Create a platform promotion') },
  '/admin/promotions/{id}': { patch: adminWrite('Edit a promotion'), delete: adminWrite('Delete a promotion') },
  '/admin/promotions/{id}/review': { post: adminWrite('Approve or reject a vendor promotion') },
  '/admin/product-videos': { get: adminRead('Paged product videos'), post: adminWrite('Upload a product video') },
  '/admin/product-videos/{id}': { delete: adminWrite('Delete a product video') },
  '/admin/campaigns': { get: adminRead('Paged product campaigns'), post: adminWrite('Create a campaign') },
  '/admin/campaigns/{id}': { patch: adminWrite('Edit a campaign'), delete: adminWrite('Delete a campaign') },
  '/admin/campaigns/{id}/status': { patch: adminWrite('Change campaign status') },
  '/admin/reviews': { get: adminRead('Paged reviews') },
  '/admin/reviews/{id}/status': { patch: adminWrite('Moderate a review') },
  '/admin/sellers': { get: adminRead('Paged seller applications') },
  '/admin/sellers/{id}': { get: adminRead('Seller detail') },
  '/admin/sellers/{id}/review': { patch: adminWrite('Approve, reject or suspend a seller') },
  '/admin/sellers/{id}/lock': { patch: adminWrite('Lock or unlock a shop') },
  '/admin/sellers/{id}/commission': { patch: adminWrite('Toggle seller commission') },
  '/admin/sellers/{id}/publishing': { patch: adminWrite('Toggle trusted publishing') },
  '/admin/sellers/{id}/document-url': { get: adminRead('Short-lived seller document URL') },
  '/admin/vendor-pickups': { get: adminRead('Cross-seller pickup queue') },
  '/admin/vendor-pickups/{id}/collected': { post: adminWrite('Mark vendor pickup collected') },
  '/admin/orders': { get: adminRead('Paged orders') },
  '/admin/orders/workflow-counts': { get: adminRead('Order workflow tab counts') },
  '/admin/orders/vendors': { get: adminRead('Vendor filter options') },
  '/admin/orders/{id}': { get: adminRead('Admin order detail') },
  '/admin/orders/{id}/confirm': { post: adminWrite('Confirm an order') },
  '/admin/orders/{id}/reject': { post: adminWrite('Reject an order') },
  '/admin/orders/{id}/cod-collection': { post: adminWrite('Record COD collection') },
  '/admin/orders/{id}/notes': { post: adminWrite('Add an admin order note') },
  '/admin/orders/{id}/batches': { get: adminRead('Delivery batches for an order') },
  '/admin/orders/batches/find-customers': { post: adminWrite('Find orders for customer batching') },
  '/admin/orders/batches/followup': { post: adminWrite('Create a follow-up delivery batch') },
  '/admin/orders/batches/combined': { post: adminWrite('Combine orders into one delivery batch') },
  '/admin/orders/batches/{id}/assign-driver': { post: adminWrite('Assign an approved driver to a batch') },
  '/admin/orders/items/{id}/cancel': { post: adminWrite('Cancel an order item with reason') },
  '/admin/orders/items/{id}/stock': { patch: adminWrite('Mark item stock unavailable or arranged') },
  '/admin/orders/pickups/overdue': { get: adminRead('Overdue vendor pickups') },
  '/admin/orders/drivers': { get: adminRead('Approved driver options') },
  '/admin/orders/drivers/cash': { get: adminRead('Driver cash summary') },
  '/admin/orders/drivers/cash/reconcile': { post: adminWrite('Reconcile driver cash') },
  '/admin/manual-orders': { get: adminRead('Paged manual orders'), post: adminWrite('Create a manual order') },
  '/admin/manual-orders/{id}': { get: adminRead('Manual order detail'), patch: adminWrite('Update a manual order'), delete: adminWrite('Delete a manual order') },
  '/admin/manual-orders/{id}/fulfillment': { get: adminRead('Manual order fulfilment') },
  '/admin/manual-orders/items/{id}/fulfillment': { patch: adminWrite('Update manual order fulfilment') },
  '/admin/manual-orders/drivers': { get: adminRead('Drivers eligible for manual orders') },
  '/admin/manual-orders/{id}/assign-driver': { post: adminWrite('Assign a driver to a manual order') },
  '/admin/manual-orders/{id}/otp/generate': { post: adminWrite('Generate a one-time delivery OTP') },
  '/admin/manual-orders/{id}/otp': { get: adminRead('Delivery OTP availability') },
  '/admin/manual-orders/{id}/proof-url': { get: adminRead('Short-lived delivery proof URL') },
  '/admin/inventory': { get: adminRead('Cross-product inventory') },
  '/admin/inventory/adjust': { post: adminWrite('Adjust one inventory record') },
  '/admin/inventory/bulk': { post: adminWrite('Adjust up to 200 inventory records') },
  '/admin/drivers/customers': { get: adminRead('Driver-access customers') },
  '/admin/drivers/customers/{id}/access': { patch: adminWrite('Toggle driver access') },
  '/admin/drivers/applications': { get: adminRead('Driver applications') },
  '/admin/drivers/applications/{id}/review': { patch: adminWrite('Review a driver application') },
  '/admin/drivers/applications/{id}/company': { patch: adminWrite('Update driver company') },
  '/admin/drivers/assignments': { get: adminRead('Driver assignments') },
  '/admin/drivers/cash': { get: adminRead('Driver cash summary') },
  '/admin/drivers/cash/reconcile': { post: adminWrite('Reconcile driver cash') },
  '/admin/drivers/{id}/document-url': { get: adminRead('Short-lived driver document URL') },
  '/admin/drivers/{id}/proof-url': { get: adminRead('Short-lived driver proof URL') },
  '/admin/customers': { get: adminRead('Paged customers') },
  '/admin/customers/{id}': { get: adminRead('Customer profile') },
  '/admin/customers/{id}/suspension': { patch: adminWrite('Suspend or restore a customer') },
  '/admin/account-suspensions': { get: adminRead('Suspension history') },
  '/admin/notifications': { get: adminRead('Acting admin inbox'), post: adminWrite('Create manual notifications') },
  '/admin/notifications/{id}/read': { patch: adminWrite('Mark one admin notification read') },
  '/admin/notifications/read-all': { post: adminWrite('Mark all admin notifications read') },
  '/admin/notifications/broadcast': { post: adminWrite('Broadcast a product notification') },
  '/admin/push/recipients': { get: adminRead('Push recipient options') },
  '/admin/push/test': { post: adminWrite('Queue a test push') },
  '/admin/cases': { get: adminRead('Paged marketplace cases') },
  '/admin/cases/{id}/decision': { patch: adminWrite('Approve, reject or resolve a case') },
  '/admin/cases/{id}/evidence-url': { get: adminRead('Short-lived complaint evidence URL') },
  '/admin/support/tickets': { get: adminRead('Paged support tickets') },
  '/admin/support/tickets/{id}/messages': { get: adminRead('Ticket conversation'), post: adminWrite('Reply to a ticket') },
  '/admin/support/tickets/{id}': { patch: adminWrite('Edit a support ticket') },
  '/admin/support/tickets/{id}/status': { patch: adminWrite('Change ticket status') },
  '/admin/refunds': { get: adminRead('Paged refund records'), post: adminWrite('Record an approved-case refund') },
  '/admin/refunds/{id}/status': { patch: adminWrite('Update a refund status') },
  '/admin/refunds/{id}/method': { patch: adminWrite('Update a refund method') },
  '/admin/settlements/balances': { get: adminRead('Seller payable balances') },
  '/admin/settlements/candidates': { get: adminRead('Eligible settlement items') },
  '/admin/settlements/batches': { get: adminRead('Paged settlement batches') },
  '/admin/settlements/items': { get: adminRead('Paged settlement items') },
  '/admin/settlements': { post: adminWrite('Record a seller settlement') },
  '/admin/store-settings': { get: adminRead('Admin-editable settings'), patch: adminWrite('Update allow-listed settings') },
  '/admin/store-settings/delivery': { get: adminRead('Delivery pricing settings'), patch: adminWrite('Update delivery pricing') },
  '/admin/store-settings/commission': { get: adminRead('Commission settings'), patch: adminWrite('Update commission settings') },
  '/admin/store-settings/food-area': { get: adminRead('Food delivery area settings'), patch: adminWrite('Update food delivery area') },
  '/admin/audit-log': { get: adminRead('Filtered audit log') },
  '/admin/uploads': { post: adminWrite('Upload to local storage'), delete: adminWrite('Delete a local upload') },
  '/admin/file-url': { get: adminRead('Short-lived signed file URL') },
} as const;

function adminRead(summary: string) {
  return { tags: ['Admin'], summary, security: [{ bearerAuth: [] }], responses: { '200': { description: summary }, '403': { description: 'Admin role and aal2 required' } } };
}

function adminWrite(summary: string) {
  return { tags: ['Admin'], summary, security: [{ bearerAuth: [] }], responses: { '200': { description: summary }, '201': { description: 'Created' }, '400': { description: 'Validation failed' }, '403': { description: 'Admin role, aal2 and verified MFA required' } } };
}

const customerApiPaths = {
  '/auth/password/verify': {
    post: { tags: ['Auth'], summary: 'Verify a password without issuing a session', responses: { '200': { description: 'Password accepted' }, '401': { description: 'Invalid password' } } },
  },
  '/auth/auth-method': {
    post: { tags: ['Auth'], summary: 'Return the configured sign-in methods for an email', responses: { '200': { description: 'Auth methods' } } },
  },
  '/auth/otp/send': {
    post: { tags: ['Auth'], summary: 'Hash and dispatch an email OTP', responses: { '200': { description: 'OTP accepted; code is never returned' } } },
  },
  '/auth/otp/verify-email': {
    post: { tags: ['Auth'], summary: 'Verify an email OTP and confirm the account', responses: { '200': { description: 'Email verified' } } },
  },
  '/auth/recovery/request': {
    post: { tags: ['Auth'], summary: 'Request password recovery only when the account has a password credential', responses: { '200': { description: 'challengeCreated=true only when a reset OTP was generated; false for Google-only, inactive or unknown accounts' } } },
  },
  '/auth/password/update': {
    post: { tags: ['Auth'], summary: 'Update the signed-in account password after re-entering the current password', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Password updated and all sessions revoked' }, '401': { description: 'Current password incorrect' } } },
  },
  '/auth/password/reset': {
    post: { tags: ['Auth'], summary: 'Reset a password with a recovery reset token and TOTP or one-time recovery code', responses: { '200': { description: 'Password reset and all sessions revoked' }, '400': { description: 'Invalid reset token or MFA code required' } } },
  },
  '/auth/mfa/challenge': {
    post: { tags: ['Auth'], summary: 'Create an MFA challenge for the signed-in account', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Challenge created' } } },
  },
  '/auth/mfa/status': {
    get: { tags: ['Auth'], summary: 'Return MFA and admin status', security: [{ bearerAuth: [] }], responses: { '200': { description: 'MFA status' } } },
  },
  '/auth/mfa/disable': {
    post: { tags: ['Auth'], summary: 'Disable TOTP after confirming the password and authenticator code', security: [{ bearerAuth: [] }], responses: { '200': { description: 'MFA disabled and all sessions revoked' }, '403': { description: 'AAL2 and verified MFA required' } } },
  },
  '/auth/google/start': {
    get: { tags: ['Auth'], summary: 'Start the local Google OAuth flow', responses: { '302': { description: 'Redirect to Google' } } },
  },
  '/auth/google/callback': {
    get: { tags: ['Auth'], summary: 'Complete the local Google OAuth flow', responses: { '302': { description: 'Redirect to the storefront callback without tokens in the URL' } } },
  },
  '/auth/google/consume': {
    post: { tags: ['Auth'], summary: 'Exchange the short-lived HttpOnly Google bridge cookie for session tokens', responses: { '200': { description: 'Session tokens' }, '401': { description: 'Bridge cookie missing, expired or invalid' } } },
  },
  '/account/profile': {
    get: { tags: ['Account'], summary: 'Read the signed-in profile', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Profile' } } },
    post: { tags: ['Account'], summary: 'Update the signed-in profile', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Updated profile' } } },
  },
  '/account/admin-status': {
    get: { tags: ['Account'], summary: 'Check whether the signed-in user is an admin', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Admin status' } } },
  },
  '/catalog/metadata': {
    get: { tags: ['Catalog'], summary: 'List active categories and approved shops', responses: { '200': { description: 'Catalog metadata' } } },
  },
  '/catalog/products': {
    get: { tags: ['Catalog'], summary: 'List published, approved products with filters', responses: { '200': { description: 'Bounded product page' } } },
  },
  '/catalog/products/by-ids': {
    get: { tags: ['Catalog'], summary: 'Resolve explicitly selected public products', responses: { '200': { description: 'Products' } } },
  },
  '/catalog/products/slug/{slug}': {
    get: { tags: ['Catalog'], summary: 'Resolve one public product by slug', responses: { '200': { description: 'Product' }, '404': { description: 'Not found' } } },
  },
  '/catalog/shops': {
    get: { tags: ['Catalog'], summary: 'List approved shops', responses: { '200': { description: 'Shops' } } },
  },
  '/catalog/shops/{sellerId}/categories': {
    get: { tags: ['Catalog'], summary: 'List categories used by a shop', responses: { '200': { description: 'Category IDs' } } },
  },
  '/catalog/heroes': {
    get: { tags: ['Catalog'], summary: 'List active homepage heroes', responses: { '200': { description: 'Heroes' } } },
  },
  '/catalog/promotions': {
    get: { tags: ['Catalog'], summary: 'List active website promotions', responses: { '200': { description: 'Promotions' } } },
  },
  '/catalog/campaigns': {
    get: { tags: ['Catalog'], summary: 'List active product campaigns', responses: { '200': { description: 'Campaigns' } } },
  },
  '/catalog/store-settings': {
    get: { tags: ['Catalog'], summary: 'Read public store settings', responses: { '200': { description: 'Settings' } } },
  },
  '/catalog/newsletter': {
    post: { tags: ['Catalog'], summary: 'Subscribe an email to the newsletter', responses: { '200': { description: 'Subscription accepted' } } },
  },
  '/customer/addresses': {
    get: { tags: ['Customer'], summary: 'List the signed-in user addresses', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Addresses' } } },
    post: { tags: ['Customer'], summary: 'Create an address', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Address created' } } },
  },
  '/customer/addresses/{id}': {
    put: { tags: ['Customer'], summary: 'Update one own address', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Address updated' } } },
    delete: { tags: ['Customer'], summary: 'Delete one own address', security: [{ bearerAuth: [] }], responses: { '204': { description: 'Deleted' } } },
  },
  '/customer/addresses/{id}/default': {
    post: { tags: ['Customer'], summary: 'Set one own address as default', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Default updated' } } },
  },
  '/customer/wishlist': {
    get: { tags: ['Customer'], summary: 'List own wishlist entries', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Wishlist' } } },
    post: { tags: ['Customer'], summary: 'Add a wishlist entry', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Added' } } },
    delete: { tags: ['Customer'], summary: 'Remove a wishlist entry', security: [{ bearerAuth: [] }], responses: { '204': { description: 'Removed' } } },
  },
  '/customer/notifications': {
    get: { tags: ['Customer'], summary: 'List own notifications', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Notifications' } } },
  },
  '/customer/notifications/{id}/read': {
    post: { tags: ['Customer'], summary: 'Mark one notification read', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Updated' } } },
  },
  '/customer/notifications/read-all': {
    post: { tags: ['Customer'], summary: 'Mark own notifications read', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Updated' } } },
  },
  '/customer/support/tickets': {
    get: { tags: ['Customer'], summary: 'List own support tickets', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Tickets' } } },
    post: { tags: ['Customer'], summary: 'Create a support ticket and email outbox event', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Ticket created' } } },
  },
  '/customer/support/tickets/{id}/messages': {
    get: { tags: ['Customer'], summary: 'List own ticket messages', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Messages' } } },
    post: { tags: ['Customer'], summary: 'Send a ticket message', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Message created' } } },
  },
  '/customer/cart': {
    get: { tags: ['Customer'], summary: 'Read the persisted cart', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Cart lines' } } },
    post: { tags: ['Customer'], summary: 'Replace the persisted cart', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Cart lines' } } },
    delete: { tags: ['Customer'], summary: 'Remove selected cart lines', security: [{ bearerAuth: [] }], responses: { '204': { description: 'Removed' } } },
  },
  '/customer/uploads': {
    post: { tags: ['Customer'], summary: 'Save a base64 image under the caller-owned path', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Uploaded' } } },
    delete: { tags: ['Customer'], summary: 'Remove a caller-owned upload', security: [{ bearerAuth: [] }], responses: { '204': { description: 'Removed' } } },
  },
  '/customer/push-token': {
    post: { tags: ['Customer'], summary: 'Register a web push token', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Registered' } } },
    delete: { tags: ['Customer'], summary: 'Remove a web push token', security: [{ bearerAuth: [] }], responses: { '204': { description: 'Removed' } } },
  },
  '/customer/account-status': {
    get: { tags: ['Customer'], summary: 'Read account status and suspension reason', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Status' } } },
  },
  '/customer/seller-profile': {
    get: { tags: ['Customer'], summary: 'Read own seller application', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Seller profile or null' } } },
    post: { tags: ['Customer'], summary: 'Apply as a seller', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Application created' } } },
    put: { tags: ['Customer'], summary: 'Update own seller application', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Application updated' } } },
  },
  '/customer/seller-profile/resubmit': {
    post: { tags: ['Customer'], summary: 'Resubmit a rejected seller application', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Application pending' } } },
  },
  '/customer/evidence-url': {
    get: { tags: ['Customer'], summary: 'Create a short-lived complaint evidence link', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Signed URL' } } },
  },
  '/customer/file-url': {
    get: { tags: ['Customer'], summary: 'Create a short-lived signed file link', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Signed URL' } } },
  },
  '/customer/push-test': {
    post: { tags: ['Customer'], summary: 'Queue a test push notification', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Queued' } } },
  },
  '/customer/email-event': {
    post: { tags: ['Customer'], summary: 'Accept a client email signal without trusting it as delivery proof', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Accepted' } } },
  },
  '/orders/delivery-quote': {
    get: { tags: ['Orders'], summary: 'Quote delivery fee from configured flat fee or distance slabs', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Quote' } } },
  },
  '/orders': {
    get: { tags: ['Orders'], summary: 'List own orders', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Orders' } } },
    post: { tags: ['Orders'], summary: 'Place a website COD order with server-side pricing and stock locking', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Order placed' }, '400': { description: 'This checkout endpoint is reserved for the website.' } } },
  },
  '/orders/by-number/{orderNumber}': {
    get: { tags: ['Orders'], summary: 'Read one own order by number', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Order or null' } } },
  },
  '/orders/items': {
    get: { tags: ['Orders'], summary: 'Read items for up to 100 own orders', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Grouped items' } } },
  },
  '/orders/{id}/items': {
    get: { tags: ['Orders'], summary: 'Read items of one own order', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Items' } } },
  },
  '/orders/delivery-otp-eligible': {
    post: { tags: ['Orders'], summary: 'Filter order IDs with a picked-up delivery', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Eligible IDs' } } },
  },
  '/orders/{id}/cancel': {
    post: { tags: ['Orders'], summary: 'Cancel one own cancellable order', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Cancelled' } } },
  },
  '/orders/{id}/delivery-otp/request': {
    post: { tags: ['Orders'], summary: 'Queue a delivery OTP email only after pickup', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Accepted' } } },
  },
  '/orders/cases/mine': {
    get: { tags: ['Orders'], summary: 'List own return/refund/complaint cases', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Cases' } } },
  },
  '/orders/cases': {
    post: { tags: ['Orders'], summary: 'Create a case for a delivered order item', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Case created' } } },
  },
  '/orders/reviews': {
    get: { tags: ['Orders'], summary: 'List own reviews', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Reviews' } } },
    post: { tags: ['Orders'], summary: 'Create a delivered-order review', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Review created' } } },
  },
  '/orders/reviews/reviewable': {
    get: { tags: ['Orders'], summary: 'Find a delivered order eligible for a review', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Order ID or null' } } },
  },
  '/orders/reviews/ownership': {
    get: { tags: ['Orders'], summary: 'Check whether a review target belongs to the caller', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Ownership flag' } } },
  },
  '/reviews': {
    get: { tags: ['Reviews'], summary: 'List approved public reviews for a product or seller', responses: { '200': { description: 'Reviews' } } },
  },
  '/files/evidence': {
    get: { tags: ['Files'], summary: 'Read a signed complaint evidence file', servers: [{ url: '/' }], responses: { '200': { description: 'File bytes' }, '403': { description: 'Invalid link' } } },
  },
  '/files/signed': {
    get: { tags: ['Files'], summary: 'Read a signed local file', servers: [{ url: '/' }], responses: { '200': { description: 'File bytes' }, '403': { description: 'Invalid link' } } },
  },
} as const;

export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'JTBazar Central API',
    version: '0.1.0',
    description:
      'Centralized REST API for JTBazar customer, vendor, admin and mobile clients. Local development build.',
  },
  servers: [{ url: '/api/v1', description: 'Local API' }],
  tags: [
    { name: 'System', description: 'Health and service metadata' },
    { name: 'Auth', description: 'Password, OTP, Google, MFA and refresh rotation' },
    { name: 'Account', description: 'Profile and admin status' },
    { name: 'Admin', description: 'Server-authorized Admin Dashboard operations' },
    { name: 'Catalog', description: 'Public products, categories, shops, promotions and settings' },
    { name: 'Customer', description: 'Addresses, cart, wishlist, notifications, support, uploads and seller application' },
    { name: 'Orders', description: 'Quotes, checkout, customer orders, cases and reviews' },
    { name: 'Reviews', description: 'Public approved reviews' },
    { name: 'Vendor', description: 'Approved-seller products, orders, inventory, promotions, support and uploads' },
    { name: 'Files', description: 'Short-lived signed local file links' },
  ],
  paths: {
    ...customerApiPaths,
    ...vendorApiPaths,
    ...adminApiPaths,
    '/health': {
      get: {
        tags: ['System'],
        summary: 'Liveness with database check',
        responses: {
          '200': {
            description: 'Service is reachable. db may be up or degraded.',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/HealthResponse' },
              },
            },
          },
        },
      },
    },
    '/health/ready': {
      get: {
        tags: ['System'],
        summary: 'Readiness probe',
        responses: {
          '200': { description: 'Database is reachable' },
          '503': { description: 'Database is not reachable' },
        },
      },
    },
    '/openapi.json': {
      get: {
        tags: ['System'],
        summary: 'OpenAPI document',
        responses: { '200': { description: 'OpenAPI 3.0 document' } },
      },
    },
    '/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register a customer account',
        responses: {
          '201': { description: 'Account created' },
          '409': { description: 'Email already in use' },
        },
      },
    },
    '/auth/login/password': {
      post: {
        tags: ['Auth'],
        summary: 'Verify password and dispatch an email OTP',
        responses: {
          '200': { description: 'Challenge created. No plaintext OTP is returned.' },
          '401': { description: 'Invalid credentials' },
        },
      },
    },
    '/auth/otp/verify': {
      post: {
        tags: ['Auth'],
        summary: 'Verify email OTP and step up to a session or MFA challenge',
        responses: {
          '200': { description: 'Session issued or MFA required' },
          '400': { description: 'Invalid or expired challenge' },
        },
      },
    },
    '/auth/mfa/verify': {
      post: {
        tags: ['Auth'],
        summary: 'Verify TOTP authenticator code',
        responses: {
          '200': { description: 'MFA session issued' },
          '403': { description: 'Authenticator verification required' },
        },
      },
    },
    '/auth/google': {
      post: {
        tags: ['Auth'],
        summary: 'Exchange a verified Google ID token for a session',
        responses: {
          '200': { description: 'Session issued or MFA required' },
          '503': { description: 'Google sign-in disabled' },
        },
      },
    },
    '/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Rotate a refresh token and issue a new access token',
        responses: {
          '200': { description: 'New token pair issued' },
          '401': { description: 'Invalid refresh token; family revoked' },
        },
      },
    },
    '/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Revoke the refresh-token family',
        responses: { '204': { description: 'Logged out' } },
      },
    },
    '/auth/mfa/setup': {
      post: {
        tags: ['Auth'],
        summary: 'Create a TOTP secret and return an otpauth URI once',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'otpauth URI returned once' } },
      },
    },
    '/auth/mfa/enable': {
      post: {
        tags: ['Auth'],
        summary: 'Enable TOTP after verifying the first code',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'TOTP enabled and old sessions revoked' } },
      },
    },
    '/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Return the authenticated account',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Current user' } },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
    schemas: {
      HealthResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['ok', 'degraded'] },
          service: { type: 'string' },
          version: { type: 'string' },
          timestamp: { type: 'string', format: 'date-time' },
          checks: {
            type: 'object',
            properties: {
              db: { $ref: '#/components/schemas/DatabaseCheck' },
            },
          },
        },
      },
      DatabaseCheck: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['up', 'down'] },
          latencyMs: { type: 'integer' },
          error: { type: 'string', nullable: true },
        },
      },
      SessionTokens: {
        type: 'object',
        properties: {
          accessToken: { type: 'string' },
          refreshToken: { type: 'string', writeOnly: true },
          expiresInSeconds: { type: 'integer' },
          refreshExpiresInSeconds: { type: 'integer' },
          aal: { type: 'string', enum: ['aal1', 'aal2'] },
          mfaVerified: { type: 'boolean' },
        },
      },
      ErrorEnvelope: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              code: { type: 'string' },
              message: { type: 'string' },
              details: { nullable: true },
              traceId: { type: 'string' },
            },
          },
        },
      },
    },
  },
} as const;
