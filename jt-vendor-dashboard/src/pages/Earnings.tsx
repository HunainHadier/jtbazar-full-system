import { useCallback, useEffect, useState } from 'react'
import { AlertCircle, ChevronLeft, ChevronRight, LoaderCircle, RefreshCw, Wallet } from 'lucide-react'
import { Badge, Button, Card, PageHeader } from '../components/ui'
import { listVendorSettlements, type VendorSettlementBatch } from '../services/marketplaceApi'
import { formatPKR } from '../utils'

const PAGE_SIZE = 20

function dateLabel(value: string | null | undefined) {
  if (!value) return 'Date unavailable'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : new Intl.DateTimeFormat('en-PK', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

export function EarningsPage() {
  const [batches, setBatches] = useState<VendorSettlementBatch[]>([])
  const [count, setCount] = useState(0)
  const [paidTotal, setPaidTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await listVendorSettlements(page, PAGE_SIZE)
      setBatches(result.batches)
      setCount(result.count)
      setPaidTotal(result.paid_total)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Settlement history could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [page])

  useEffect(() => { void load() }, [load])
  const pageCount = Math.max(1, Math.ceil(count / PAGE_SIZE))

  return <div className="space-y-4">
    <PageHeader eyebrow={<><Wallet size={12}/> Earnings & settlements</>} title="Recorded payouts." description="This page shows settlement batches recorded by JTBazar Admin and their item-level payout, commission and reference details. Pending amounts are not estimated here." actions={<Button variant="secondary" onClick={() => void load()} disabled={loading}>{loading ? <LoaderCircle size={13} className="animate-spin"/> : <RefreshCw size={13}/>} Refresh</Button>}/>
    <Card className="p-4"><p className="text-[9px] font-semibold uppercase tracking-wider text-muted">Total recorded as paid</p><p className="mt-2 font-display text-2xl font-semibold text-forest tabular">{loading ? '—' : formatPKR(paidTotal)}</p><p className="mt-1 text-[9px] text-muted">Sum of settlement batches currently marked paid in the JTBazar ledger.</p></Card>
    {error ? <Card className="border border-red-200 bg-red-50 p-4"><div className="flex items-start gap-2 text-xs text-red-800"><AlertCircle size={15}/><div><strong>Settlement history is unavailable</strong><p className="mt-1">{error}</p></div></div><Button size="sm" variant="secondary" className="mt-3" onClick={() => void load()}>Try again</Button></Card> : null}
    <Card className="overflow-hidden">
      {loading ? <div className="flex items-center justify-center gap-2 p-12 text-xs text-muted"><LoaderCircle size={15} className="animate-spin"/>Loading recorded settlements…</div> : batches.length === 0 ? <div className="p-10 text-center"><Wallet size={24} className="mx-auto text-muted"/><p className="mt-2 text-xs font-semibold text-ink">No recorded payouts yet</p><p className="mt-1 text-[10px] text-muted">Completed vendor payout records will appear here.</p></div> : <div className="divide-y divide-line">{batches.map(batch => <section key={batch.id} className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><strong className="text-sm text-forest">{formatPKR(Number(batch.amount ?? 0))}</strong><Badge tone={String(batch.status).toLowerCase() === 'paid' ? 'forest' : 'amber'}>{String(batch.status).replaceAll('_', ' ')}</Badge><Badge tone="outline">{String(batch.method).replaceAll('_', ' ')}</Badge></div><p className="mt-1 text-[10px] text-muted">Recorded {dateLabel(batch.paid_at)} · {batch.items?.length ?? 0} order item(s)</p>{batch.reference ? <p className="mt-1 text-[10px] text-ink">Reference: <span className="font-mono">{batch.reference}</span></p> : null}{batch.admin_note ? <p className="mt-1 text-[10px] text-muted">Note: {batch.admin_note}</p> : null}</div><Button size="sm" variant="secondary" onClick={() => setExpanded(current => current === batch.id ? null : batch.id)}>{expanded === batch.id ? 'Hide details' : 'View payout details'}</Button></div>
        {expanded === batch.id ? <div className="mt-3 overflow-x-auto rounded-lg border border-line"><table className="w-full min-w-[620px] text-left text-[10px]"><thead className="bg-cream-50 text-muted"><tr><th className="p-2">Order</th><th className="p-2">Product</th><th className="p-2">Qty</th><th className="p-2">Gross</th><th className="p-2">Commission</th><th className="p-2">Vendor payout</th></tr></thead><tbody>{(batch.items ?? []).map(item => <tr key={item.id} className="border-t border-line"><td className="p-2">{item.order_number ?? '—'}</td><td className="p-2">{item.product_name_snapshot}</td><td className="p-2">{item.quantity}</td><td className="p-2">{formatPKR(Number(item.gross_amount ?? 0))}</td><td className="p-2">{formatPKR(Number(item.commission_amount ?? 0))}</td><td className="p-2 font-semibold">{formatPKR(Number(item.payout_amount ?? 0))}</td></tr>)}</tbody></table></div> : null}
      </section>)}</div>}
    </Card>
    {!loading && count > PAGE_SIZE ? <div className="flex items-center justify-between"><p className="text-[10px] text-muted">Page {page + 1} of {pageCount} · {count} settlement batch(es)</p><div className="flex gap-2"><Button size="sm" variant="secondary" disabled={page === 0} onClick={() => { setExpanded(null); setPage(current => Math.max(0, current - 1)) }}><ChevronLeft size={14}/> Previous</Button><Button size="sm" variant="secondary" disabled={page + 1 >= pageCount} onClick={() => { setExpanded(null); setPage(current => Math.min(pageCount - 1, current + 1)) }}>Next <ChevronRight size={14}/></Button></div></div> : null}
  </div>
}
