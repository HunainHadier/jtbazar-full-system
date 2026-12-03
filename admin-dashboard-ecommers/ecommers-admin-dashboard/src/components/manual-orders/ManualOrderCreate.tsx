import { useEffect, useMemo, useState } from 'react'
import { Check, Plus, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useToast } from '../../contexts/ToastContext'
import { convertManualOrderDraftRest, getManualOrderProduct, listManualOrderCustomers, listManualOrderDraftsRest, listManualOrders, quoteManualOrderRest, saveManualOrderRest, updateManualOrderDraftRest } from '../../lib/adminClient'
import { createAdminIdempotencyKey } from '../../services/admin/adminService'
import { listAdminProducts, type AdminProduct } from '../../services/admin/adminService'

type Row = Record<string, any>
type Line = { product_id: string; variant_id: string | null; quantity: number }
const inputStyle = { width: '100%', padding: '10px 12px', border: '1px solid var(--admin-border,#d9dee7)', borderRadius: 8, background: 'var(--admin-surface,#fff)', color: 'inherit', font: 'inherit' }
const labelStyle = { display: 'grid', gap: 6, fontSize: 13, fontWeight: 600 as const }

export function ManualOrderCreate() {
  const { push } = useToast()
  const [products, setProducts] = useState<AdminProduct[]>([])
  const [customers, setCustomers] = useState<Row[]>([])
  const [orders, setOrders] = useState<Row[]>([])
  const [drafts, setDrafts] = useState<Row[]>([])
  const [count, setCount] = useState(0)
  const [search, setSearch] = useState('')
  const [customerSearch, setCustomerSearch] = useState('')
  const [customerId, setCustomerId] = useState('')
  const [draftId, setDraftId] = useState('')
  const [draftKey, setDraftKey] = useState('')
  const [channelNote, setChannelNote] = useState('')
  const [addressSnapshot, setAddressSnapshot] = useState<Row>({})
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [address, setAddress] = useState('')
  const [city, setCity] = useState('')
  const [instructions, setInstructions] = useState('')
  const [channel, setChannel] = useState('WHATSAPP')
  const [payment, setPayment] = useState('COD')
  const [phoneEvidence, setPhoneEvidence] = useState('')
  const [consentEvidence, setConsentEvidence] = useState('')
  const [lines, setLines] = useState<Line[]>([{ product_id: '', variant_id: null, quantity: 1 }])
  const [variantMap, setVariantMap] = useState<Record<string, Row[]>>({})
  const [stockMap, setStockMap] = useState<Record<string, number>>({})
  const [quote, setQuote] = useState<Row | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [formOpen, setFormOpen] = useState(false)

  const reload = async () => {
    const [result, savedDrafts] = await Promise.all([listManualOrders(search, 0, 50), listManualOrderDraftsRest()])
    setOrders(result.items); setCount(result.count); setDrafts(savedDrafts)
  }
  useEffect(() => {
    void Promise.all([listAdminProducts(''), reload()]).then(([catalog]) => setProducts(catalog)).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Manual order data could not load.'))
  }, [])
  useEffect(() => { void listManualOrderCustomers(customerSearch).then(setCustomers).catch(() => setCustomers([])) }, [customerSearch])
  useEffect(() => { void reload().catch((e: unknown) => setError(e instanceof Error ? e.message : 'Orders could not load.')) }, [search])
  useEffect(() => {
    for (const productId of new Set(lines.map((item) => item.product_id).filter(Boolean))) {
      if (variantMap[productId]) continue
      void getManualOrderProduct(productId).then((product) => {
        setVariantMap((current) => ({ ...current, [productId]: Array.isArray(product.variants) ? product.variants : [] }))
        const rows = Array.isArray(product.inventories) ? product.inventories : []
        setStockMap((current) => ({ ...current, ...Object.fromEntries(rows.map((row: Row) => [`${productId}|${row.variant_id ?? ''}`, Number(row.quantity ?? 0)])) }))
      }).catch(() => setVariantMap((current) => ({ ...current, [productId]: [] })))
    }
  }, [lines, variantMap])
  const availableProducts = useMemo(() => products.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()) || (p.sku ?? '').toLowerCase().includes(search.toLowerCase())), [products, search])
  const payload = (): Row => ({
    idempotency_key: draftId && draftKey ? draftKey : createAdminIdempotencyKey('manual-order'), draft_id: draftId || null, channel, customer_id: customerId || null,
    customer_name: name.trim(), customer_phone: phone.trim(), customer_email: email.trim() || null,
    channel_note: channelNote || null,
    shipping_address: { ...addressSnapshot, recipient_name: name.trim(), phone: phone.trim(), address_line_1: address.trim(), city: city.trim(), delivery_instructions: instructions.trim() || null },
    customer_note: instructions.trim() || null, items: lines, payment_method: payment,
    phone_verified: Boolean(phoneEvidence.trim()), phone_verification_evidence: phoneEvidence.trim() || null,
    consent_status: 'recorded', consent_evidence: consentEvidence.trim() || null,
  })
  const getQuote = async () => {
    setBusy(true); setError('')
    try { setQuote(await quoteManualOrderRest(payload())) }
    catch (e) { setError(e instanceof Error ? e.message : 'Quote could not be calculated.') }
    finally { setBusy(false) }
  }
  const save = async (draft: boolean) => {
    setBusy(true); setError('')
    try {
      const input = payload()
      if (!draft && !draftId && quote && Array.isArray(quote.lines)) {
        input.expected_lines = quote.lines.map((item: Row) => ({
          product_id: item.product_id,
          variant_id: item.variant_id ?? null,
          quantity: item.quantity,
          unit_price: item.unit_price,
        }))
      }
      const result = !draft && draftId
        ? await convertManualOrderDraftRest(draftId, input)
        : draft && draftId
          ? await updateManualOrderDraftRest(draftId, input)
          : await saveManualOrderRest(input, draft)
      const record = result.order ?? result
      push(draft ? 'Manual order draft saved.' : `Order ${record.order_number ?? ''} saved, awaiting customer and fulfilment acceptance.`, 'success')
      if (draft) { setDraftId(record.id); setDraftKey(record.idempotency_key) }
      else { setName(''); setPhone(''); setEmail(''); setAddress(''); setCity(''); setInstructions(''); setPhoneEvidence(''); setConsentEvidence(''); setCustomerId(''); setDraftId(''); setDraftKey(''); setChannelNote(''); setAddressSnapshot({}); setLines([{ product_id: '', variant_id: null, quantity: 1 }]); setQuote(null); setFormOpen(false) }
      await reload()
    } catch (e) { setError(e instanceof Error ? e.message : 'Manual order could not be saved.') }
    finally { setBusy(false) }
  }
  const money = (value: unknown) => `PKR ${Number(value ?? 0).toLocaleString('en-PK', { maximumFractionDigits: 2 })}`
  const resumeDraft = (draft: Row) => {
    setFormOpen(true)
    const addressData = draft.shipping_address && typeof draft.shipping_address === 'object' ? draft.shipping_address : {}
    setDraftId(draft.id); setDraftKey(draft.idempotency_key ?? ''); setAddressSnapshot(addressData); setCustomerId(draft.customer_id ?? '')
    setName(draft.customer_name ?? ''); setPhone(draft.customer_phone ?? ''); setEmail(draft.customer_email ?? '')
    setAddress(addressData.address_line_1 ?? ''); setCity(addressData.city ?? ''); setInstructions(addressData.delivery_instructions ?? draft.customer_note ?? '')
    setChannel(draft.channel ?? 'WHATSAPP'); setChannelNote(draft.channel_note ?? '')
    setPhoneEvidence(draft.phone_verification_evidence ?? ''); setConsentEvidence(draft.consent_evidence ?? '')
    setLines(Array.isArray(draft.items) && draft.items.length ? draft.items : [{ product_id: '', variant_id: null, quantity: 1 }])
    setQuote(null); setError('')
  }
  return <section className="admin-content">
    <div className="admin-page-heading"><div><p className="admin-kicker">Orders &amp; fulfilment</p><h2>Manual Orders</h2><p className="admin-copy">Record and review orders from WhatsApp, phone, social media or direct customers.</p></div><button type="button" className="admin-button" onClick={() => { setFormOpen(true); setError('') }}><Plus size={15}/> Create manual order</button></div>
    {formOpen && <form className="admin-panel" onSubmit={(e) => { e.preventDefault(); void save(false) }} style={{ display: 'grid', gap: 16 }}>
      <div className="admin-panel-heading"><div><p className="admin-kicker">Step 1</p><h3>Customer and source</h3></div></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 12 }}>
        <label style={labelStyle}>Find existing customer<input style={inputStyle} value={customerSearch} onChange={(e) => setCustomerSearch(e.target.value)} placeholder="Name, phone or email" /></label>
        <label style={labelStyle}>Match<select style={inputStyle} value={customerId} onChange={(e) => { const c = customers.find((x) => x.id === e.target.value); setCustomerId(e.target.value); if (c) { setName(c.full_name ?? ''); setPhone(c.phone ?? ''); setEmail(c.email ?? '') } }}><option value="">New customer / no match</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.full_name || 'Customer'} · {c.phone || c.email}</option>)}</select></label>
        <label style={labelStyle}>Customer name<input required style={inputStyle} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label style={labelStyle}>Verified phone<input required style={inputStyle} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="03001234567" /></label>
        <label style={labelStyle}>Email {customerId ? '' : '(required for new customer)'}<input style={inputStyle} type="email" required={!customerId} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label style={labelStyle}>Order source<select style={inputStyle} value={channel} onChange={(e) => setChannel(e.target.value)}>{[['WHATSAPP','WhatsApp'],['PHONE_CALL','Phone Call'],['FACEBOOK','Facebook'],['INSTAGRAM','Instagram'],['DIRECT_CUSTOMER','Direct Customer'],['OTHER','Other']].map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label style={labelStyle}>Source note (optional)<input style={inputStyle} value={channelNote} onChange={(e) => setChannelNote(e.target.value)} /></label>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}><label style={labelStyle}>Delivery address<input required style={inputStyle} value={address} onChange={(e) => setAddress(e.target.value)} /></label><label style={labelStyle}>City<input required style={inputStyle} value={city} onChange={(e) => setCity(e.target.value)} /></label></div>
      <label style={labelStyle}>Delivery instructions<textarea style={inputStyle} value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={2} /></label>
      <div className="admin-panel-heading"><div><p className="admin-kicker">Step 2</p><h3>Catalog product and stock</h3></div></div>
      <button type="button" className="admin-button admin-button--outline" onClick={() => setLines((current) => [...current, { product_id: '', variant_id: null, quantity: 1 }])}><Plus size={15}/> Add product</button>
      {lines.map((line, index) => {
        const product = products.find((p) => p.id === line.product_id)
        const available = stockMap[`${line.product_id}|${line.variant_id ?? ''}`] ?? (line.variant_id ? 0 : Number((product as any)?.inventory ?? 0))
        return <div key={index} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr auto', gap: 12, alignItems: 'end' }}>
          <label style={labelStyle}>Product<select required style={inputStyle} value={line.product_id} onChange={(e) => { const value = e.target.value; setLines((current) => current.map((item, i) => i === index ? { ...item, product_id: value, variant_id: null } : item)); setQuote(null) }}><option value="">Choose published product</option>{availableProducts.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.sku || 'no SKU'}</option>)}</select><small>Price {product ? money(product.price) : '—'} · Available stock {product ? available : '—'}</small></label>
          <label style={labelStyle}>Variant<select style={inputStyle} value={line.variant_id ?? ''} onChange={(e) => { setLines((current) => current.map((item, i) => i === index ? { ...item, variant_id: e.target.value || null } : item)); setQuote(null) }}><option value="">Default</option>{(variantMap[line.product_id] ?? []).map((v) => <option key={v.id} value={v.id}>{v.option_label}: {v.option_value} · {v.sku || ''}</option>)}</select></label>
          <label style={labelStyle}>Quantity<input type="number" min={1} max={99} required style={inputStyle} value={line.quantity} onChange={(e) => { setLines((current) => current.map((item, i) => i === index ? { ...item, quantity: Number(e.target.value) } : item)); setQuote(null) }} /></label>
          <button type="button" className="admin-button admin-button--outline" disabled={lines.length === 1} onClick={() => { setLines((current) => current.filter((_, i) => i !== index)); setQuote(null) }}>Remove</button>
        </div>
      })}
      <div className="admin-panel-heading"><div><p className="admin-kicker">Step 3</p><h3>Payment and customer confirmation</h3></div></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(210px,1fr))', gap: 12 }}><label style={labelStyle}>Payment method<select style={inputStyle} value={payment} onChange={(e) => setPayment(e.target.value)}><option value="COD">Cash on delivery</option><option value="BANK_TRANSFER">Bank transfer</option><option value="CARD">Card</option><option value="UNCONFIRMED">Unconfirmed</option></select></label><label style={labelStyle}>Phone verification evidence<input required style={inputStyle} value={phoneEvidence} onChange={(e) => setPhoneEvidence(e.target.value)} placeholder="e.g. WhatsApp number confirmed" /></label><label style={labelStyle}>Customer consent evidence<input required style={inputStyle} value={consentEvidence} onChange={(e) => setConsentEvidence(e.target.value)} placeholder="e.g. Customer approved items and total" /></label></div>
      {quote && <div className="admin-panel" style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}><span>Subtotal: {money(quote.item_subtotal)}</span><span>Discount: {money(quote.discount_amount)}</span><span>Delivery: {money(quote.delivery_fee)}</span><strong>Total: {money(quote.total)}</strong></div>}
      {error && <p role="alert" className="admin-error">{error}</p>}
      <div className="admin-action-row"><button type="button" className="admin-button admin-button--outline" disabled={busy || lines.some((item) => !item.product_id)} onClick={() => void getQuote()}><Search size={15}/> Get server quote</button><button type="button" className="admin-button admin-button--outline" disabled={busy || lines.some((item) => !item.product_id)} onClick={() => void save(true)}>Save draft</button><button className="admin-button" disabled={busy || !quote}><Check size={15}/>{busy ? 'Saving…' : 'Create pending order'}</button></div>
      <small className="admin-copy">Saving a draft or pending order does not reserve stock. Reservation happens after customer confirmation and every fulfilment owner accepts.</small>
      <button type="button" className="admin-button admin-button--outline" disabled={busy} onClick={() => setFormOpen(false)}>Cancel</button>
    </form>}
    <div className="admin-panel" style={{ marginTop: 18 }}><div className="admin-panel-heading"><div><p className="admin-kicker">Existing orders</p><h3>{count} manual orders</h3></div></div><label className="admin-search admin-table-tools__search"><Search size={16}/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search order, customer or phone"/></label><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Order</th><th>Customer</th><th>Source</th><th>Created by</th><th>Total</th><th>Status</th></tr></thead><tbody>{orders.map((o) => <tr key={o.id}><td><Link to={`/admin/manual-orders/${o.id}`}>{o.order_number}</Link></td><td>{o.customer_name}<small>{o.customer_phone}</small></td><td>{o.manual_channel}</td><td>{o.created_by?.full_name ?? o.created_by_id ?? '—'}</td><td>{money(o.total)}</td><td>{o.order_status} · {o.confirmation_status}</td></tr>)}</tbody></table></div></div>
    <div className="admin-panel" style={{ marginTop: 18 }}><div className="admin-panel-heading"><div><p className="admin-kicker">Saved drafts</p><h3>{drafts.length} drafts</h3></div></div>{drafts.map((draft) => <div key={draft.id} className="admin-action-row" style={{ justifyContent: 'space-between', padding: 10, borderBottom: '1px solid var(--admin-border,#d9dee7)' }}><span><strong>{draft.customer_name}</strong> · {draft.customer_phone} · {draft.channel} · Draft</span><button type="button" className="admin-button admin-button--outline" onClick={() => resumeDraft(draft)}>Resume draft</button></div>)}</div>
  </section>
}
