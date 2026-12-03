import { useCallback, useEffect, useState } from 'react'
import { LoaderCircle, Plus, RefreshCw, Send } from 'lucide-react'
import { Badge, Button, Card, EmptyState, Field, inputClass, Modal } from '../components/ui'
import { createVendorBannerRequest, listVendorBannerRequests, listVendorProducts, reviseVendorBannerRequest, uploadVendorPromotionImage, type VendorBannerRequest, type VendorProduct } from '../services/marketplaceApi'
import { publicFileUrl } from '../lib/upload'
import { useApp } from '../store'

const initial = { title: '', description: '', ctaText: 'Shop now', ctaDestination: '', placement: 'hero_banner', startsAt: '', endsAt: '', notes: '' }

function pathFromUploadedUrl(value: string) {
  const path = new URL(value, window.location.origin).pathname
  if (!path.startsWith('/files/shop-images/')) throw new Error('The uploaded image is not in local shop image storage.')
  return path
}

function iso(value: string) { return value ? new Date(value).toISOString() : '' }

function requestStatusTone(status: string): 'forest' | 'danger' | 'amber' | 'neutral' {
  if (status === 'approved') return 'forest'
  if (status === 'rejected') return 'danger'
  if (status === 'changes_requested') return 'amber'
  return 'neutral'
}

export function VendorBannerRequests() {
  const { pushToast } = useApp()
  const [rows, setRows] = useState<VendorBannerRequest[]>([])
  const [products, setProducts] = useState<VendorProduct[]>([])
  const [productIds, setProductIds] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState(initial)
  const [editing, setEditing] = useState<VendorBannerRequest | null>(null)
  const [desktopFile, setDesktopFile] = useState<File | null>(null)
  const [mobileFile, setMobileFile] = useState<File | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try { setRows(await listVendorBannerRequests()); setError('') }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Requests could not be loaded.') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => {
    void load()
    void listVendorProducts().then(setProducts).catch(() => setProducts([]))
  }, [load])

  function closeForm() {
    if (saving) return
    setFormOpen(false)
    setForm(initial)
    setEditing(null)
    setDesktopFile(null)
    setMobileFile(null)
    setProductIds([])
  }

  function startNew() {
    setForm(initial)
    setEditing(null)
    setDesktopFile(null)
    setMobileFile(null)
    setProductIds([])
    setFormOpen(true)
  }

  function edit(row: VendorBannerRequest) {
    setEditing(row)
    setForm({ title: row.title, description: row.description, ctaText: row.cta_text, ctaDestination: row.cta_destination, placement: row.placement, startsAt: row.starts_at?.slice(0, 16) ?? '', endsAt: row.ends_at?.slice(0, 16) ?? '', notes: row.vendor_notes ?? '' })
    setProductIds((row.product_ids ?? []).map(String))
    setDesktopFile(null)
    setMobileFile(null)
    setFormOpen(true)
  }

  async function submit(status: 'draft' | 'submitted' = 'submitted') {
    setSaving(true)
    try {
      if (!editing && !desktopFile) throw new Error('Upload desktop artwork to submit the request.')
      if (!form.ctaDestination.startsWith('/') || form.ctaDestination.startsWith('//')) throw new Error('Use a JTBazar internal page path for the button link.')
      if (!form.startsAt || !form.endsAt || Date.parse(form.endsAt) <= Date.parse(form.startsAt)) throw new Error('Choose a valid start and end time.')
      const oldDesktop = editing?.desktop_image_url as string | undefined
      const oldMobile = editing?.mobile_image_url as string | null | undefined
      const desktop = desktopFile ? pathFromUploadedUrl((await uploadVendorPromotionImage(desktopFile)).url) : oldDesktop
      const mobile = mobileFile ? pathFromUploadedUrl((await uploadVendorPromotionImage(mobileFile)).url) : oldMobile
      const payload = { title: form.title, description: form.description, desktop_image_url: desktop, mobile_image_url: mobile || null, cta_text: form.ctaText, cta_destination: form.ctaDestination, placement: form.placement, starts_at: iso(form.startsAt), ends_at: iso(form.endsAt), product_ids: productIds, vendor_notes: form.notes, status }
      if (editing) await reviseVendorBannerRequest(editing.id, payload)
      else await createVendorBannerRequest(payload)
      pushToast(status === 'draft' && !editing ? 'Draft saved' : editing ? 'Request resubmitted' : 'Request submitted', status === 'draft' && !editing ? 'You can return to this draft and submit it for Admin review.' : 'JTBazar Admin will review the homepage placement.', 'success')
      setFormOpen(false)
      setForm(initial)
      setEditing(null)
      setDesktopFile(null)
      setMobileFile(null)
      setProductIds([])
      await load()
    } catch (cause) {
      pushToast('Request not saved', cause instanceof Error ? cause.message : 'Please review the form.', 'error')
    } finally { setSaving(false) }
  }

  return <section className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Homepage placement</p><h2 className="text-lg font-bold">Homepage banner requests</h2><p className="text-xs text-slate-500">Admin approval is required before a vendor banner can appear on the homepage.</p></div>
      <div className="flex gap-2"><Button variant="secondary" onClick={() => void load()} disabled={loading}><RefreshCw size={14} /> Refresh</Button><Button variant="primary" onClick={startNew}><Plus size={14} /> Request banner</Button></div>
    </div>
    {error ? <Card className="p-4 text-sm text-red-700">{error}</Card> : null}
    <Card className="overflow-hidden p-0">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left text-xs">
          <thead className="bg-cream-100 text-[10px] uppercase tracking-wide text-muted"><tr><th className="p-3">Banner</th><th className="p-3">Placement</th><th className="p-3">Schedule</th><th className="p-3">Status</th><th className="p-3">Action</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.id} className="border-t border-line align-middle">
            <td className="p-3"><div className="flex items-center gap-3"><img className="h-12 w-20 shrink-0 rounded-md object-cover" src={publicFileUrl(row.desktop_image_url) ?? undefined} alt="" /><span className="min-w-0"><strong className="block truncate">{row.title}</strong><small className="block max-w-sm truncate text-muted">{row.description || 'No campaign message'}</small></span></div></td>
            <td className="p-3">{String(row.placement).replaceAll('_', ' ')}</td>
            <td className="p-3"><span className="block">{new Date(row.starts_at).toLocaleString()}</span><span className="text-muted">to {new Date(row.ends_at).toLocaleString()}</span></td>
            <td className="p-3"><Badge tone={requestStatusTone(row.status)}>{row.status.replaceAll('_', ' ')}</Badge></td>
            <td className="p-3">{['rejected', 'changes_requested', 'draft', 'submitted'].includes(row.status) ? <Button size="sm" variant="secondary" onClick={() => edit(row)}>{row.status === 'submitted' ? 'Edit submission' : 'Revise request'}</Button> : <span className="text-muted">{row.status === 'approved' ? 'Live when scheduled' : row.status === 'under_review' ? 'Currently under review' : 'With Admin for review'}</span>}</td>
          </tr>)}
          {!loading && rows.length === 0 ? <tr><td colSpan={5} className="p-8"><EmptyState title="No homepage requests" description="Choose Request banner to start a submission for Admin review." /></td></tr> : null}
          {loading && rows.length === 0 ? <tr><td colSpan={5} className="p-8 text-center"><LoaderCircle className="mx-auto animate-spin" /></td></tr> : null}
          </tbody>
        </table>
      </div>
    </Card>

    <Modal open={formOpen} onClose={closeForm} title={editing ? 'Revise homepage banner request' : 'Request a homepage banner'} description="Admin approval is required before the banner can appear." size="lg" footer={<><Button variant="secondary" onClick={closeForm} disabled={saving}>Cancel</Button>{!editing ? <Button variant="secondary" onClick={() => void submit('draft')} disabled={saving}>Save draft</Button> : null}<Button variant="primary" onClick={() => void submit()} disabled={saving}>{saving ? <LoaderCircle size={14} className="animate-spin" /> : editing ? <Send size={14} /> : <Plus size={14} />}{editing ? 'Resubmit for review' : 'Submit request'}</Button></>}>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Field label="Request title"><input className={inputClass} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} maxLength={240} /></Field>
        <Field label="Requested placement"><select className={inputClass} value={form.placement} onChange={e => setForm({ ...form, placement: e.target.value })}><option value="hero_banner">Homepage hero banner</option><option value="top_promo">Top promotion strip</option></select></Field>
        <Field label="Campaign message" className="sm:col-span-2"><textarea className={`${inputClass} h-auto py-2`} rows={2} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} maxLength={5000} /></Field>
        <Field label="Desktop artwork (max 5 MB)"><input className={inputClass} type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={e => setDesktopFile(e.target.files?.[0] ?? null)} />{editing && !desktopFile ? <img className="mt-2 h-20 w-36 rounded-md object-cover" src={publicFileUrl(editing.desktop_image_url) ?? undefined} alt="Current desktop banner" /> : null}</Field>
        <Field label="Mobile artwork (optional)"><input className={inputClass} type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={e => setMobileFile(e.target.files?.[0] ?? null)} /></Field>
        <Field label="Button label"><input className={inputClass} value={form.ctaText} onChange={e => setForm({ ...form, ctaText: e.target.value })} maxLength={120} /></Field>
        <Field label="JTBazar page path"><input className={inputClass} placeholder="/shop/product-name" value={form.ctaDestination} onChange={e => setForm({ ...form, ctaDestination: e.target.value })} maxLength={512} /></Field>
        <Field label="Starts at"><input className={inputClass} type="datetime-local" value={form.startsAt} onChange={e => setForm({ ...form, startsAt: e.target.value })} /></Field>
        <Field label="Ends at"><input className={inputClass} type="datetime-local" value={form.endsAt} onChange={e => setForm({ ...form, endsAt: e.target.value })} /></Field>
        <Field label="Notes for Admin" className="sm:col-span-2"><textarea className={`${inputClass} h-auto py-2`} rows={2} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} maxLength={2000} /></Field>
        {products.filter(product => product.publication_status === 'published').length ? <fieldset className="sm:col-span-2"><legend className="mb-2 text-xs font-semibold">Related published products (optional)</legend><div className="grid gap-2 sm:grid-cols-2">{products.filter(product => product.publication_status === 'published').map(product => <label key={product.id} className="flex min-w-0 items-start gap-2 rounded-lg border border-line p-2 text-xs"><input className="mt-0.5 shrink-0" type="checkbox" checked={productIds.includes(String(product.id))} onChange={event => setProductIds(current => event.target.checked ? [...current, String(product.id)] : current.filter(id => id !== String(product.id)))} /><span className="break-words">{product.name}</span></label>)}</div></fieldset> : null}
      </div>
      {editing?.admin_feedback ? <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">Admin feedback: {editing.admin_feedback}</p> : null}
    </Modal>
  </section>
}
