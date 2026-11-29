// Flow 7: vendor_kind change (ecommerce -> home_food) only via approved support ticket.
// Active orders must block the change and legacy products must be archived.
import {
  api, db, ensureCategory, ensureProduct, ensureSeller, ensureUser,
  must, placeOrder, runFlow, tokenFor, uid,
} from './e2e-harness.mjs';

runFlow('flow-07 vendor type change via ticket approval', async () => {
  const client = db();
  const customer = await ensureUser('audit+customer-07@test.local');
  const vendorUser = await ensureUser('audit+vendor-07@test.local', ['VENDOR']);
  const adminUser = await ensureUser('audit+admin@test.local', ['ADMIN']);
  const seller = await ensureSeller(vendorUser, { vendorType: 'ecommerce' });
  const category = await ensureCategory('audit Vendor Kind');
  const product = await ensureProduct({ sellerId: seller.id, categoryId: category.id, price: 450 });

  const activeOrder = await placeOrder(tokenFor(customer), customer, [{ product_id: product.id, quantity: 1 }]);
  must((await client.order.findUniqueOrThrow({ where: { id: activeOrder.orderId } })).orderStatus === 'PENDING',
    'active order exists before vendor_kind change');

  const vendorToken = tokenFor(vendorUser, ['VENDOR']);
  const selfChangeBody = {
    shop_name: seller.shopName,
    slug: seller.slug,
    description: seller.description,
    current_address: seller.currentAddress,
    complete_address: seller.completeAddress,
    contact_email: vendorUser.email,
    phone: seller.phone || '03001234567',
    vendor_type: 'home_food',
    business_type: 'individual_seller',
  };

  let selfChangeBlocked = false;
  try {
    await api('/customer/seller-profile', { method: 'PUT', token: vendorToken, body: selfChangeBody });
  } catch (error) {
    selfChangeBlocked = error.status === 400 || error.status === 403;
  }
  must(selfChangeBlocked, 'direct vendor_kind self-change is rejected while an active order exists');

  const ticket = await api('/customer/support/tickets', {
    method: 'POST', token: vendorToken,
    body: { subject: 'Change vendor kind', message: `Approve vendor_kind change for ${uid('req')}` },
  });
  await api(`/admin/support/tickets/${ticket.ticket.id}`, {
    method: 'PATCH', token: tokenFor(adminUser, ['ADMIN']),
    body: { admin_response: 'Approved: change vendor kind to home_food after active orders close.' },
  });
  await api(`/admin/support/tickets/${ticket.ticket.id}/status`, {
    method: 'PATCH', token: tokenFor(adminUser, ['ADMIN']), body: { status: 'resolved' },
  });

  const changed = await client.sellerProfile.findUniqueOrThrow({ where: { id: seller.id } });
  must(changed.vendorType === 'home_food', 'approved ticket applied vendor_kind change');
  const oldProduct = await client.product.findUniqueOrThrow({ where: { id: product.id } });
  must(oldProduct.publicationStatus === 'ARCHIVED', 'old ecommerce products were archived on vendor_kind change');
});
