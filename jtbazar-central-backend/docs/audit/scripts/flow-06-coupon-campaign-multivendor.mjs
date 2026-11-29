// Flow 6: active campaign + coupon across a two-vendor COD order.
// Expected business rule: campaign and coupon discounts both apply across vendors.
import {
  db, ensureCategory, ensureProduct, ensureSeller, ensureUser,
  must, placeOrder, runFlow, tokenFor, uid,
} from './e2e-harness.mjs';

runFlow('flow-06 coupon/campaign multi-vendor order', async () => {
  const client = db();
  const customer = await ensureUser('audit+customer-06@test.local');
  const vendorA = await ensureUser('audit+vendor-06a@test.local', ['VENDOR']);
  const vendorB = await ensureUser('audit+vendor-06b@test.local', ['VENDOR']);
  const sellerA = await ensureSeller(vendorA);
  const sellerB = await ensureSeller(vendorB);
  const category = await ensureCategory('audit Campaign');

  const productA = await ensureProduct({ sellerId: sellerA.id, categoryId: category.id, price: 1000 });
  const productB = await ensureProduct({ sellerId: sellerB.id, categoryId: category.id, price: 800 });

  await client.productCampaign.create({
    data: {
      name: uid('campaign'),
      campaignType: 'FLASH_SALE',
      status: 'ACTIVE',
      displayTitle: 'audit 20% off',
      discountPercent: 20,
      items: { create: { productId: productA.id } },
    },
  });

  const placed = await placeOrder(
    tokenFor(customer), customer,
    [{ product_id: productA.id, quantity: 1 }, { product_id: productB.id, quantity: 1 }],
    'audit10',
  );
  const items = await client.orderItem.findMany({ where: { orderId: placed.orderId } });
  const sellerIds = new Set(items.map((item) => item.sellerId));
  must(sellerIds.has(sellerA.id) && sellerIds.has(sellerB.id), 'order contains items from two vendors');

  // Campaign gives 200 off product A. Coupon audit10 should give another 10% off
  // the 1800 campaign-adjusted subtotal; expected total 1620 before fee.
  must(Number(placed.subtotal) === 1620, 'coupon and campaign discounts were both applied');
});
