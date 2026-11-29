// Flow 2: JTBazar-owned product (seller_id null) must have no commission.
import {
  api, db, ensureCategory, ensureProduct, ensureUser,
  markDeliveredFixture, must, placeOrder, runFlow, tokenFor, uid,
} from './e2e-harness.mjs';

runFlow('flow-02 platform-owned product no commission', async () => {
  const client = db();
  const customer = await ensureUser('audit+customer-02@test.local');
  const adminUser = await ensureUser('audit+admin@test.local', ['ADMIN']);
  const category = await ensureCategory('audit Platform Owned');
  const product = await ensureProduct({ sellerId: null, categoryId: category.id, price: 500, commissionPercent: 0 });

  const placed = await placeOrder(tokenFor(customer), customer, [{ product_id: product.id, quantity: 1 }]);
  const item = await client.orderItem.findFirstOrThrow({ where: { orderId: placed.orderId } });
  must(item.sellerId === null, 'order item belongs to platform-owned seller');
  must(Number(item.commissionPercentSnapshot ?? 0) === 0, 'platform item commission percent is 0');

  await api(`/admin/orders/${placed.orderId}/confirm`, {
    method: 'POST', token: tokenFor(adminUser, ['ADMIN']), body: {},
  });
  await markDeliveredFixture(item.id);

  const candidates = await api('/admin/settlements/candidates', {
    token: tokenFor(adminUser, ['ADMIN']), query: { seller_id: '' },
  });
  const platformRow = (candidates.items || []).find((row) => row.id === item.id);
  must(platformRow, 'platform-owned delivered item is represented in a no-commission settlement ledger');
  must(Number(platformRow.commission_amount ?? 0) === 0, 'platform settlement records zero commission');
  console.log('[INFO] platform item', item.id, uid('checked'));
});
