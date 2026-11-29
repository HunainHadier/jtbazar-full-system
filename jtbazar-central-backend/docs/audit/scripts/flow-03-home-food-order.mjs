// Flow 3: home food small menu item with daily quantity, then accept -> preparing -> ready.
import {
  api, db, ensureCategory, ensureProduct, ensureSeller, ensureUser,
  must, placeOrder, runFlow, tokenFor,
} from './e2e-harness.mjs';

runFlow('flow-03 home food order lifecycle', async () => {
  const client = db();
  const customer = await ensureUser('audit+customer-03@test.local');
  const vendorUser = await ensureUser('audit+food-vendor@test.local', ['VENDOR']);
  const adminUser = await ensureUser('audit+admin@test.local', ['ADMIN']);
  const seller = await ensureSeller(vendorUser, { vendorType: 'home_food' });
  const category = await ensureCategory('audit Home Food', true);
  const product = await ensureProduct({
    sellerId: seller.id,
    categoryId: category.id,
    price: 350,
    isDailyItem: true,
    dailyStatus: 'AVAILABLE',
    dailyAvailableQuantity: 5,
    foodSellingUnit: 'plate',
    foodUnitPrice: 350,
    foodQuantityIncrement: 1,
    foodMinimumQuantity: 1,
  });

  const placed = await placeOrder(tokenFor(customer), customer, [{ product_id: product.id, quantity: 2 }]);
  const item = await client.orderItem.findFirstOrThrow({ where: { orderId: placed.orderId } });
  const inventory = await client.inventory.findFirstOrThrow({ where: { productId: product.id } });
  must(Number(inventory.quantity) === 3, 'daily available quantity was decremented by 2');

  await api(`/admin/orders/${placed.orderId}/confirm`, {
    method: 'POST', token: tokenFor(adminUser, ['ADMIN']), body: {},
  });

  const beforeReady = await client.orderItem.findUniqueOrThrow({ where: { id: item.id } });
  must(['ACCEPTED', 'PREPARING'].includes(beforeReady.vendorFulfillmentStatus),
    'vendor accept/preparing transition exists before ready');

  await api(`/vendor/orders/${placed.orderId}/ready`, {
    method: 'POST', token: tokenFor(vendorUser, ['VENDOR']), body: { note: 'home food ready' },
  });
  const afterReady = await client.orderItem.findUniqueOrThrow({ where: { id: item.id } });
  console.log('[INFO] vendor fulfillment after ready:', afterReady.vendorFulfillmentStatus);
});
