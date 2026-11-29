// Flow 4: customer cancel before dispatch works; after dispatch/RTO must be supported.
import {
  api, db, ensureCategory, ensureProduct, ensureSeller, ensureUser,
  must, placeOrder, runFlow, tokenFor,
} from './e2e-harness.mjs';

runFlow('flow-04 cancel before dispatch and after dispatch/RTO', async () => {
  const client = db();
  const customer = await ensureUser('audit+customer-04@test.local');
  const vendorUser = await ensureUser('audit+vendor-04@test.local', ['VENDOR']);
  const adminUser = await ensureUser('audit+admin@test.local', ['ADMIN']);
  const driverUser = await ensureUser('audit+driver-04@test.local', ['DRIVER']);
  const seller = await ensureSeller(vendorUser);
  const category = await ensureCategory('audit Cancel');
  const product = await ensureProduct({ sellerId: seller.id, categoryId: category.id, price: 800 });
  const customerToken = tokenFor(customer);
  const adminToken = tokenFor(adminUser, ['ADMIN']);

  const first = await placeOrder(customerToken, customer, [{ product_id: product.id, quantity: 1 }]);
  await api(`/orders/${first.orderId}/cancel`, { method: 'POST', token: customerToken });
  const cancelled = await client.order.findUniqueOrThrow({ where: { id: first.orderId } });
  must(cancelled.orderStatus === 'CANCELLED', 'order cancelled before dispatch');

  const second = await placeOrder(customerToken, customer, [{ product_id: product.id, quantity: 1 }]);
  await api(`/admin/orders/${second.orderId}/confirm`, { method: 'POST', token: adminToken, body: {} });

  const application = await client.driverApplication.create({
    data: {
      userId: driverUser.id,
      fullName: 'audit Driver',
      phone: '03001234567',
      status: 'APPROVED',
    },
  });
  await client.driverAssignment.create({
    data: {
      orderId: second.orderId,
      driverUserId: driverUser.id,
      assignedById: adminUser.id,
      status: 'PICKED_UP',
    },
  });

  let blocked = false;
  try {
    await api(`/orders/${second.orderId}/cancel`, { method: 'POST', token: customerToken });
  } catch (error) {
    blocked = error.status === 400;
  }
  must(blocked, 'customer cancel is blocked after driver pickup');

  let rtoAvailable = false;
  try {
    await api(`/admin/orders/${second.orderId}/rto`, { method: 'POST', token: adminToken, body: {} });
    rtoAvailable = true;
  } catch {
    rtoAvailable = false;
  }
  must(rtoAvailable, 'admin RTO / return-to-vendor endpoint exists after failed dispatch');
  console.log('[INFO] approved driver application', application.id);
});
