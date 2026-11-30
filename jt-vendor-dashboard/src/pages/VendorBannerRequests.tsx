import { useCallback, useEffect, useState } from 'react'
import { CalendarDays, LoaderCircle, Plus, RefreshCw, Send } from 'lucide-react'
import { Badge, Button, Card, EmptyState, Field, inputClass } from '../components/ui'
import { createVendorBannerRequest, listVendorBannerRequests, listVendorProducts, reviseVendorBannerRequest, uploadVendorPromotionImage, type VendorBannerRequest, type VendorProduct } from '../services/marketplaceApi'
import { useApp } from '../store'

const initial = { title: '', description: '', ctaText: 'Shop now', ctaDestination: '', placement: 'hero_banner', startsAt: '', endsAt: '', notes: '' }
function pathFromUploadedUrl(value: string) {
  const path = new URL(value, window.location.origin).pathname
  if (!path.startsWith('/files/shop-images/')) throw new Error('The uploaded image is not in local shop image storage.')
  return path
}
function iso(value: string) { return value ? new Date(value).toISOString() : '' }

export function VendorBannerRequests() {
  const { pushToast } = useApp()
  const [rows, setRows] = useState<VendorBannerRequest[]>([])
  const [products, setProducts] = useState<VendorProduct[]>([])
  const [productIds, setProductIds] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState(initial)
  const [editing, setEditing] = useState<VendorBannerRequest | null>(null)
  const [desktopFile, setDesktopFile] = useState<File | null>(null)
  const [mobileFile, setMobileFile] = useState<File | null>(null)
  const load = useCallback(async () => { setLoading(true); try { setRows(await listVendorBannerRequests()); setError('') } catch (cause) { setError(cause instanceof Error ? cause.message : 'Requests could not be loaded.') } finally { setLoading(false) } }, [])
  useEffect(() => { void load(); void listVendorProducts().then(setProducts).catch(() => setProducts([])) }, [load])
  const reset = () => { setForm(initial); setEditing(null); setDesktopFile(null); setMobileFile(null); setProductIds([]) }
  const edit = (row: VendorBannerRequest) => { setEditing(row); setForm({ title: row.title, description: row.description, ctaText: row.cta_text, ctaDestination: row.cta_destination, placement: row.placement, startsAt: row.starts_at?.slice(0, 16) ?? '', endsAt: row.ends_at?.slice(0, 16) ?? '', notes: row.vendor_notes ?? '' }); setProductIds((row.product_ids ?? []).map(String)); setDesktopFile(null); setMobileFile(null) }
  const submit = async (status: 'draft' | 'submitted' = 'submitted') => {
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
      reset(); await load()
    } catch (cause) { pushToast('Request not saved', cause instanceof Error ? cause.message : 'Please review the form.', 'error') }
    finally { setSaving(false) }
  }
  return <section className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Homepage placement</p><h2 className="text-lg font-bold">Homepage banner requests</h2><p className="text-xs text-slate-500">Admin approval is required before a vendor banner can appear on the homepage.</p></div><Button variant="secondary" onClick={() => void load()} disabled={loading}><RefreshCw size={14} /> Refresh</Button></div>
    {error ? <Card className="p-4 text-sm text-red-700">{error}</Card> : null}
    <Card className="grid gap-3 p-4 sm:grid-cols-2">
      <Field label="Request title"><input className={inputClass} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} maxLength={240} /></Field>
      <Field label="Requested placement"><select className={inputClass} value={form.placement} onChange={e => setForm({ ...form, placement: e.target.value })}><option value="hero_banner">Homepage hero banner</option><option value="top_promo">Top promotion strip</option></select></Field>
      <Field label="Campaign message" className="sm:col-span-2"><textarea className={`${inputClass} h-auto py-2`} rows={2} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} maxLength={5000} /></Field>
      <Field label="Desktop artwork (max 5 MB)"><input className={inputClass} type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={e => setDesktopFile(e.target.files?.[0] ?? null)} /></Field>
      <Field label="Mobile artwork (optional)"><input className={inputClass} type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={e => setMobileFile(e.target.files?.[0] ?? null)} /></Field>
      <Field label="Button label"><input className={inputClass} value={form.ctaText} onChange={e => setForm({ ...form, ctaText: e.target.value })} maxLength={120} /></Field>
      <Field label="JTBazar page path"><input className={inputClass} placeholder="/shop/product-name" value={form.ctaDestination} onChange={e => setForm({ ...form, ctaDestination: e.target.value })} maxLength={512} /></Field>
      <Field label="Starts at"><input className={inputClass} type="datetime-local" value={form.startsAt} onChange={e => setForm({ ...form, startsAt: e.target.value })} /></Field>
      <Field label="Ends at"><input className={inputClass} type="datetime-local" value={form.endsAt} onChange={e => setForm({ ...form, endsAt: e.target.value })} /></Field>
      <Field label="Notes for Admin" className="sm:col-span-2"><textarea className={`${inputClass} h-auto py-2`} rows={2} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} maxLength={2000} /></Field>
      {products.filter(product => product.publication_status === 'published').length ? <fieldset className="sm:col-span-2"><legend className="mb-2 text-xs font-semibold">Related published products (optional)</legend><div className="grid gap-2 sm:grid-cols-2">{products.filter(product => product.publication_status === 'published').map(product => <label key={product.id} className="flex items-center gap-2 rounded-lg border border-line p-2 text-xs"><input type="checkbox" checked={productIds.includes(String(product.id))} onChange={event => setProductIds(current => event.target.checked ? [...current, String(product.id)] : current.filter(id => id !== String(product.id)))} />{product.name}</label>)}</div></fieldset> : null}
      <div className="flex gap-2 sm:col-span-2">{!editing ? <Button variant="secondary" onClick={() => void submit('draft')} disabled={saving}>Save draft</Button> : null}<Button variant="primary" onClick={() => void submit()} disabled={saving}>{saving ? <LoaderCircle size={14} className="animate-spin" /> : editing ? <Send size={14} /> : <Plus size={14} />}{editing ? 'Resubmit for review' : 'Submit request'}</Button>{editing ? <Button variant="secondary" onClick={reset}>Cancel edit</Button> : null}</div>
    </Card>
    <div className="space-y-3">{loading && !rows.length ? <Card className="p-8 text-center"><LoaderCircle className="mx-auto animate-spin" /></Card> : rows.map(row => <Card key={row.id} className="grid gap-3 p-4 sm:grid-cols-[140px_1fr]"><img className="h-24 w-full rounded-lg object-cover" src={row.desktop_image_url} alt={row.title} /><div><div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">{row.title}</h3><Badge tone={row.status === 'approved' ? 'forest' : row.status === 'rejected' ? 'danger' : row.status === 'changes_requested' ? 'amber' : 'neutral'}>{row.status.replaceAll('_', ' ')}</Badge></div><p className="mt-1 text-xs text-slate-500"><CalendarDays size={12} className="mr-1 inline" />{new Date(row.starts_at).toLocaleString()} – {new Date(row.ends_at).toLocaleString()} · {row.placement}</p><p className="mt-1 text-sm">{row.description}</p>{row.admin_feedback ? <p className="mt-2 rounded bg-amber-50 p-2 text-xs text-amber-800">Admin feedback: {row.admin_feedback}</p> : null}{['rejected', 'changes_requested', 'draft'].includes(row.status) ? <Button variant="secondary" onClick={() => edit(row)}>Revise request</Button> : null}<details className="mt-2 text-xs"><summary className="cursor-pointer">Submission history</summary><ul className="mt-1">{(row.history ?? []).map((event: any, index: number) => <li key={index}>{event.action} · {event.created_at}{event.reason ? ` · ${event.reason}` : ''}</li>)}</ul></details>{row.resulting_promotion ? <p className="mt-2 text-xs text-emerald-700">Promotion status: {row.resulting_promotion.status}</p> : null}</div></Card>)}{!loading && !rows.length ? <EmptyState title="No homepage requests" description="Create a request above for Admin review." /> : null}</div>
  </section>
}
