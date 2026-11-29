// Flow 5: return/refund after delivery must reduce the vendor payable balance.
import {
  api, db, ensureCategory, ensureProduct, ensureSeller, ensureUser,
  markDeliveredFixture, must, placeOrder, runFlow, tokenFor,
} from './e2e-harness.mjs';

runFlow('flow-05 return/refund impacts vendor balance', async () => {
  const client = db();
  const customer = await ensureUser('audit+customer-05@test.local');
  const vendorUser = await ensureUser('audit+vendor-05@test.local', ['VENDOR']);
  const adminUser = await ensureUser('audit+admin@test.local', ['ADMIN']);
  const seller = await ensureSeller(vendorUser);
  const category = await ensureCategory('audit Refund');
  const product = await ensureProduct({ sellerId: seller.id, categoryId: category.id, price: 1000 });

  const placed = await placeOrder(tokenFor(customer), customer, [{ product_id: product.id, quantity: 1 }]);
  const item = await client.orderItem.findFirstOrThrow({ where: { orderId: placed.orderId } });
  await markDeliveredFixture(item.id);

  const evidencePath = `${customer.id}/${placed.orderId}-proof.jpg`;
  const created = await api('/orders/cases', {
    method: 'POST', token: tokenFor(customer),
    body: {
      order_id: placed.orderId,
      order_item_id: item.id,
      seller_id: seller.id,
      case_type: 'return',
      reason: 'audit damaged item',
      evidence_path: evidencePath,
    },
  });
  const caseId = created.case.id;

  const adminToken = tokenFor(adminUser, ['ADMIN']);
  await api(`/admin/cases/${caseId}/decision`, {
    method: 'PATCH', token: adminToken,
    body: { decision: 'approved', admin_decision: 'audit approved refund' },
  });

  const before = await api('/admin/settlements/balances', { token: adminToken });
  const beforeRow = before.find((row) => row.seller_id === seller.id);
  const beforePayable = Number(beforeRow ? beforeRow.payable : 0);

  const refund = await api('/admin/refunds', {
    method: 'POST', token: adminToken,
    body: { case_id: caseId, amount: 200, method: 'cash', note: 'audit cash refund' },
  });
  await api(`/admin/refunds/${refund.id}/status`, {
    method: 'PATCH', token: adminToken, body: { status: 'completed' },
  });

  const after = await api('/admin/settlements/balances', { token: adminToken });
  const afterRow = after.find((row) => row.seller_id === seller.id);
  const afterPayable = Number(afterRow ? afterRow.payable : 0);
  must(beforePayable - afterPayable === 200, 'completed refund reduced vendor payable by 200');
});
