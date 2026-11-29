// Flow 1: ecommerce COD order -> admin confirm -> pickup -> COD ledger ->
// delivery -> settlement with 10% commission.
// Expected business rule: vendor payout = 90% of delivered line total.
import {
  api, db, ensureCategory, ensureProduct, ensureSeller, ensureUser,
  markDeliveredFixture, must, placeOrder, runFlow, tokenFor, uid,
} from './e2e-harness.mjs';

runFlow('flow-01 ecommerce COD settlement 10% commission', async () => {
  const client = db();
  const customer = await ensureUser('audit+customer-01@test.local');
  const vendorUser = await ensureUser('audit+vendor-01@test.local', ['VENDOR']);
  const adminUser = await ensureUser('audit+admin@test.local', ['ADMIN']);
  const seller = await ensureSeller(vendorUser);
  const category = await ensureCategory('audit Ecommerce');

  await client.appSetting.upsert({
    where: { key: 'store.commission_percent' },
    create: { key: 'store.commission_percent', value: 10 },
    update: { value: 10 },
  });

  const product = await ensureProduct({ sellerId: seller.id, categoryId: category.id, price: 1000, commissionPercent: 10 });
  const placed = await placeOrder(tokenFor(customer), customer, [{ product_id: product.id, quantity: 1 }]);
  must(placed.isNewOrder === true, 'new COD order was created');

  const item = await client.orderItem.findFirstOrThrow({ where: { orderId: placed.orderId } });
  must(Number(item.lineTotal) === 1000, 'line total is 1000');

  await api(`/admin/orders/${placed.orderId}/confirm`, {
    method: 'POST', token: tokenFor(adminUser, ['ADMIN']), body: {},
  });
  await api(`/vendor/orders/${placed.orderId}/ready`, {
    method: 'POST', token: tokenFor(vendorUser, ['VENDOR']), body: { note: 'audit-ready-for-pickup' },
  });

  const pickup = await client.vendorPickup.findFirstOrThrow({
    where: { orderId: placed.orderId, sellerId: seller.id },
  });
  await api(`/admin/vendor-pickups/${pickup.id}/collected`, {
    method: 'POST', token: tokenFor(adminUser, ['ADMIN']), body: {},
  });
  await api(`/admin/orders/${placed.orderId}/cod-collection`, {
    method: 'POST', token: tokenFor(adminUser, ['ADMIN']),
    body: { amounts: [{ id: item.id, amount: 1000 }] },
  });
  await markDeliveredFixture(item.id);

  const candidates = await api('/admin/settlements/candidates', {
    token: tokenFor(adminUser, ['ADMIN']), query: { seller_id: seller.id },
  });
  must(candidates.items.some((row) => row.id === item.id), 'delivered item appears in settlement candidates');

  const batch = await api('/admin/settlements', {
    method: 'POST', token: tokenFor(adminUser, ['ADMIN']),
    body: { seller_id: seller.id, item_ids: [item.id], method: 'cash', reference: uid('settle') },
  });
  const settlementItem = await client.settlementItem.findUniqueOrThrow({
    where: { orderItemId: item.id },
  });
  must(Number(settlementItem.grossAmount) === 1000, 'gross amount is 1000');
  must(Number(settlementItem.commissionAmount) === 100, '10% commission was snapshotted and settled');
  must(Number(settlementItem.payoutAmount) === 900, 'vendor payout is 900');
  console.log('[INFO] settlement batch', batch.id);
});
