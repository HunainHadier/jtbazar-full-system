import { useEffect, useRef, useState } from 'react'
import { Check, RefreshCw, Truck, X, ShieldCheck, Users, PackageCheck, Save, FileImage } from 'lucide-react'
import { getAdminClient } from '../lib/adminClient'

type DriverApplication = { id: string; user_id: string; full_name: string; phone: string; vehicle_type: string; status: string; admin_note: string | null; created_at: string; current_address: string | null; cnic_front_path: string | null; cnic_back_path: string | null; vehicle_plate_image_path: string | null; company_name: string | null }
type DriverCustomer = { user_id: string; email: string; full_name: string; phone: string; driver_enabled: boolean }
type DriverAssignment = { assignment_id: string; order_id: string; order_number: string; customer_name: string; driver_user_id: string; driver_name: string; driver_phone: string; assignment_status: string; assigned_at: string; picked_up_at: string | null; delivered_at: string | null; driver_company_name: string | null; failed_reason: string | null; failed_note: string | null; delivery_batch_number: string | null; delivery_proof_path: string | null; cod_collected_amount: number | null; cash_reconciled_amount: number | null; order_type?: string }
type DriverCashRow = { assignment_id: string; order_id: string; order_number: string; customer_name: string; driver_user_id: string; driver_name: string; payment_method: string; order_total: number; collected_amount: number | null; reconciled_amount: number | null; reconciled_at: string | null; reconciliation_note: string | null; delivered_at: string | null; order_type?: string }

function statusLabel(value: string | null | undefined): string {
  const labels: Record<string, string> = { pending: 'Pending review', approved: 'Approved', rejected: 'Rejected', suspended: 'Suspended', assigned: 'Assigned', picked_up: 'Picked up', delivered: 'Delivered', failed: 'Failed', cancelled: 'Cancelled' }
  return labels[value ?? ''] ?? String(value ?? '—').replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function statusClass(value: string | null | undefined): string {
  return `admin-status admin-status--${String(value ?? '').toLowerCase().replace(/_/g, '-')}`
}

export function DriverManagement() {
  const db = getAdminClient() as any
  const [customers, setCustomers] = useState<DriverCustomer[]>([])
  const [customerSearch, setCustomerSearch] = useState('')
  const [selectedCustomer, setSelectedCustomer] = useState('')
  const [applications, setApplications] = useState<DriverApplication[]>([])
  const [assignments, setAssignments] = useState<DriverAssignment[]>([])
  const [cashRows, setCashRows] = useState<DriverCashRow[]>([])
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [companyNames, setCompanyNames] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'deliveries' | 'drivers' | 'cash'>('deliveries')
  const [selectedApplicationId, setSelectedApplicationId] = useState<string | null>(null)
  const [applicationDetailTab, setApplicationDetailTab] = useState<'profile' | 'documents' | 'review'>('profile')
  const [trackingDriver, setTrackingDriver] = useState('all')
  const [trackingPage, setTrackingPage] = useState(1)
  const trackingPageSize = 12
  const refreshTimer = useRef<number | null>(null)
  const refreshing = useRef(false)
  const refreshQueued = useRef(false)

  async function load() {
    setError(null)
    const [settings, apps, assignmentRows, manualAssignmentRows, cashResults, manualCashResults] = await Promise.all([
      db.rpc('admin_list_driver_customers'),
      db.rpc('admin_list_driver_applications'),
      db.rpc('admin_list_driver_assignments_v2'),
      db.rpc('admin_list_all_manual_order_driver_assignments'),
      db.rpc('admin_list_driver_cash_reconciliation'),
      db.rpc('admin_list_manual_order_driver_cash_reconciliation')
    ])
    const failure = settings.error || apps.error || assignmentRows.error || manualAssignmentRows.error || cashResults.error || manualCashResults.error
    if (failure) throw new Error(failure.message)
    setCustomers(settings.data ?? [])
    setApplications(apps.data ?? [])
    setAssignments([
      ...(assignmentRows.data ?? []).map((row: DriverAssignment) => ({ ...row, order_type: 'online' })),
      ...(manualAssignmentRows.data ?? []).map((row: DriverAssignment) => ({ ...row, order_type: 'manual' }))
    ].sort((a, b) => new Date(b.assigned_at).getTime() - new Date(a.assigned_at).getTime()))
    setCashRows([
      ...(cashResults.data ?? []).map((row: DriverCashRow) => ({ ...row, order_type: 'online' })),
      ...(manualCashResults.data ?? []).map((row: DriverCashRow) => ({ ...row, order_type: 'manual' }))
    ].sort((a, b) => new Date(b.delivered_at ?? '').getTime() - new Date(a.delivered_at ?? '').getTime()))
    setNotes(Object.fromEntries((apps.data ?? []).map((a: DriverApplication) => [a.id, a.admin_note ?? ''])))
    setCompanyNames(Object.fromEntries((apps.data ?? []).map((a: DriverApplication) => [a.id, a.company_name ?? ''])))
  }

  useEffect(() => { void load().catch(e => setError(e.message || 'Could not load driver operations.')).finally(() => setLoading(false)) }, [])

  // Realtime changes are frequent during fulfilment. Coalesce them into one
  // refresh and never run two loads at the same time, so the table does not
  // flicker or overwrite a newer state with an older response.
  useEffect(() => {
    let active = true
    function scheduleRefresh() {
      if (!active) return
      if (refreshTimer.current !== null) window.clearTimeout(refreshTimer.current)
      refreshTimer.current = window.setTimeout(() => { refreshTimer.current = null; void runRefresh() }, 400)
    }
    async function runRefresh() {
      if (!active) return
      if (refreshing.current) { refreshQueued.current = true; return }
      refreshing.current = true
      try {
        await load()
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not refresh driver operations.')
      } finally {
        refreshing.current = false
        if (active && refreshQueued.current) {
          refreshQueued.current = false
          scheduleRefresh()
        }
      }
    }
    const channel = db.channel('admin-driver-operations-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'order_items' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'driver_assignments' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'manual_order_driver_assignments' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'manual_orders' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'delivery_batches' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'driver_applications' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customer_driver_access' }, scheduleRefresh)
      .subscribe()

    return () => {
      active = false
      if (refreshTimer.current !== null) window.clearTimeout(refreshTimer.current)
      refreshTimer.current = null
      void db.removeChannel(channel)
    }
  }, [])

  async function setCustomerAccess(customer: DriverCustomer) {
    setBusy(true); setError(null); setSuccess(null)
    try {
      const { error: rpcError } = await db.rpc('admin_set_customer_driver_access', { p_user_id: customer.user_id, p_enabled: !customer.driver_enabled })
      if (rpcError) throw rpcError
      setSuccess((customer.full_name || customer.email) + ': driver option ' + (!customer.driver_enabled ? 'enabled' : 'disabled') + '.')
      await load()
    } catch (e: any) {
      setError(e?.message || 'Could not update customer driver access.')
    } finally {
      setBusy(false)
    }
  }

  async function reviewApplication(app: DriverApplication, decision: 'approve' | 'reject' | 'suspend') {
    setBusy(true); setError(null); setSuccess(null)
    try {
      const { error: rpcError } = await db.rpc('admin_review_driver_application', {
        p_application_id: app.id, p_decision: decision, p_admin_note: notes[app.id] ?? null
      })
      if (rpcError) throw rpcError
      setSuccess('Application ' + ({ approve: 'approved', reject: 'rejected', suspend: 'suspended' }[decision]) + ' for ' + app.full_name + '.')
      await load()
    } catch (e: any) {
      setError(e?.message || 'Could not review driver application.')
    } finally {
      setBusy(false)
    }
  }

  async function saveCompanyName(app: DriverApplication) {
    setBusy(true); setError(null); setSuccess(null)
    try {
      const { error: rpcError } = await db.rpc('admin_update_driver_company_name', {
        p_user_id: app.user_id,
        p_company_name: (companyNames[app.id] ?? '').trim() || null
      })
      if (rpcError) throw rpcError
      setSuccess('Company name saved for ' + app.full_name + '.')
      await load()
    } catch (e: any) {
      setError(e?.message || 'Could not save company name.')
    } finally {
      setBusy(false)
    }
  }

  async function openDriverDocument(path: string | null) {
    if (!path) return
    const tab = window.open('about:blank', '_blank')
    try {
      const { data, error: storageError } = await db.storage.from('driver-documents').createSignedUrl(path, 300)
      if (storageError) throw storageError
      if (tab) tab.location.href = data.signedUrl
    } catch (e: any) {
      tab?.close()
      setError(e?.message || 'Could not open driver document.')
    }
  }

  async function reconcileCash(row: DriverCashRow) {
    const rawAmount = window.prompt(`Cash received from ${row.driver_name} for ${row.order_number}. Driver recorded: PKR ${Number(row.collected_amount ?? 0).toLocaleString()}. Enter the cash amount received:`)
    if (rawAmount === null) return
    const amount = Number(rawAmount.replace(/,/g, '').trim())
    if (!Number.isFinite(amount) || amount < 0) { setError('Enter a valid non-negative cash amount.'); return }
    const note = amount !== Number(row.collected_amount ?? 0) ? window.prompt('Amount differs from driver record. Add a reconciliation note (required):') : window.prompt('Optional reconciliation note:')
    if (note === null) return
    if (amount !== Number(row.collected_amount ?? 0) && !note.trim()) { setError('A note is required when the cash amount differs.'); return }
    setBusy(true); setError(null); setSuccess(null)
    try {
      const reconcileRpc = row.order_type === 'manual' ? 'admin_reconcile_manual_order_driver_cash' : 'admin_reconcile_driver_cash'
      const { error: rpcError } = await db.rpc(reconcileRpc, { p_assignment_id: row.assignment_id, p_amount: amount, p_note: note.trim() || null })
      if (rpcError) throw rpcError
      setSuccess(`Cash reconciliation saved for ${row.order_number}.`)
      await load()
    } catch (e: any) { setError(e?.message || 'Could not reconcile driver cash.') }
    finally { setBusy(false) }
  }

  async function openDeliveryProof(row: DriverCashRow) {
    const tab = window.open('about:blank', '_blank')
    try {
      const proofRpc = row.order_type === 'manual' ? 'admin_get_manual_order_delivery_proof_path' : 'admin_get_driver_delivery_proof_path'
      const { data: path, error: rpcError } = await db.rpc(proofRpc, { p_assignment_id: row.assignment_id })
      if (rpcError) throw rpcError
      if (!path) throw new Error('No delivery photo proof was uploaded for this order.')
      const proofBucket = String(path).includes('/delivery_proofs/') ? 'delivery-proofs' : 'driver-documents'
      const { data, error: storageError } = await db.storage.from(proofBucket).createSignedUrl(path, 300)
      if (storageError) throw storageError
      if (tab) tab.location.href = data.signedUrl
    } catch (e: any) {
      tab?.close()
      setError(e?.message || 'Could not open delivery proof.')
    }
  }

  const filteredCustomers = customers.filter(c => {
    const q = customerSearch.trim().toLowerCase()
    return !q || [c.full_name, c.email, c.phone].some(v => (v ?? '').toLowerCase().includes(q))
  })
  const selected = customers.find(c => c.user_id === selectedCustomer)
  const trackingDrivers = Array.from(new Map(assignments.map(a => [a.driver_user_id, { id: a.driver_user_id, name: a.driver_name || 'Driver', phone: a.driver_phone || '' }])).values()).sort((a, b) => a.name.localeCompare(b.name))
  const filteredAssignments = trackingDriver === 'all' ? assignments : assignments.filter(a => a.driver_user_id === trackingDriver)
  const trackingPageCount = Math.max(1, Math.ceil(filteredAssignments.length / trackingPageSize))
  const safeTrackingPage = Math.min(trackingPage, trackingPageCount)
  const visibleAssignments = filteredAssignments.slice((safeTrackingPage - 1) * trackingPageSize, safeTrackingPage * trackingPageSize)
  const selectedApplication = applications.find((app) => app.id === selectedApplicationId) ?? null
  const applicationTabs = [
    { id: 'profile' as const, label: 'Profile' },
    { id: 'documents' as const, label: 'Verification documents' },
    { id: 'review' as const, label: 'Review decision' },
  ]
  return (
    <main className="admin-content driver-management">
      <div className="admin-page-heading driver-page-heading">
        <div className="driver-heading-copy">
          <p className="admin-kicker">People &amp; marketplace</p>
          <h2>Drivers</h2>
          <p>Review driver applications, manage access, track deliveries and reconcile COD. Rider assignments are created from Orders.</p>
        </div>
        <button className="admin-button admin-button--outline" onClick={() => { setLoading(true); void load().catch(e => setError(e.message)).finally(() => setLoading(false)) }} disabled={busy || loading}><RefreshCw size={16}/> Refresh</button>
      </div>

      {error && <div className="driver-alert driver-alert--error">{error}</div>}
      {success && <div className="driver-alert driver-alert--success">{success}</div>}

      <div className="driver-simple-tabs" role="tablist" aria-label="Driver sections">
        <button type="button" role="tab" aria-selected={activeTab === 'deliveries'} className={activeTab === 'deliveries' ? 'is-active' : ''} onClick={() => setActiveTab('deliveries')}><Truck size={16}/> Tracking <span>{assignments.length}</span></button>
        <button type="button" role="tab" aria-selected={activeTab === 'drivers'} className={activeTab === 'drivers' ? 'is-active' : ''} onClick={() => setActiveTab('drivers')}><Users size={16}/> Drivers <span>{applications.length}</span></button>
        <button type="button" role="tab" aria-selected={activeTab === 'cash'} className={activeTab === 'cash' ? 'is-active' : ''} onClick={() => setActiveTab('cash')}><ShieldCheck size={16}/> COD cash <span>{cashRows.filter(r => !r.reconciled_at && r.collected_amount != null).length}</span></button>
      </div>

      {activeTab === 'deliveries' && <section className="admin-panel driver-panel driver-simple-panel">
        <div className="admin-section-heading"><div><h2>Delivery tracking</h2><p>Read-only tracking. All batch creation, assignment and pickup actions are handled from Orders.</p></div><PackageCheck size={22}/></div>
        <div className="driver-access-fields" style={{ gridTemplateColumns: 'minmax(220px, 1fr) auto', alignItems: 'end', marginBottom: 14 }}>
          <label htmlFor="delivery-tracking-driver">Filter by driver</label>
          <select id="delivery-tracking-driver" className="driver-control" value={trackingDriver} onChange={e => { setTrackingDriver(e.target.value); setTrackingPage(1) }}>
            <option value="all">All drivers ({assignments.length})</option>
            {trackingDrivers.map(driver => <option key={driver.id} value={driver.id}>{driver.name}{driver.phone ? ` — ${driver.phone}` : ''}</option>)}
          </select>
          <span className="driver-empty" style={{ margin: 0 }}>Showing {filteredAssignments.length === 0 ? 0 : (safeTrackingPage - 1) * trackingPageSize + 1}–{Math.min(safeTrackingPage * trackingPageSize, filteredAssignments.length)} of {filteredAssignments.length}</span>
        </div>
        <div className="admin-table-wrap driver-table-wrap"><table className="admin-table driver-table">
          <thead><tr><th>Order</th><th>Customer</th><th>Driver</th><th>Status</th><th>Assigned</th></tr></thead>
          <tbody>{visibleAssignments.map(a => <tr key={a.assignment_id}>
            <td><strong>{a.order_number}</strong>{a.order_type === 'manual' ? <small>Manual Order</small> : null}{a.delivery_batch_number ? <><br/><small>{a.delivery_batch_number}</small></> : null}</td>
            <td>{a.customer_name}</td>
            <td><strong>{a.driver_name || 'Driver'}</strong><br/><small>{a.driver_phone}</small></td>
            <td><span className={statusClass(a.assignment_status)}>{statusLabel(a.assignment_status)}</span>{a.failed_reason ? <small><br/>{statusLabel(a.failed_reason)}{a.failed_note ? ' — ' + a.failed_note : ''}</small> : null}</td>
            <td>{new Date(a.assigned_at).toLocaleDateString()}</td>
          </tr>)}</tbody>
        </table></div>
        {filteredAssignments.length === 0 && <p className="driver-empty">{assignments.length === 0 ? 'No deliveries assigned yet.' : 'No deliveries found for this driver.'}</p>}
        {filteredAssignments.length > trackingPageSize && <div className="driver-review-actions" style={{ justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
          <button type="button" className="admin-button admin-button--outline" disabled={safeTrackingPage <= 1} onClick={() => setTrackingPage(p => Math.max(1, p - 1))}>Previous</button>
          <span className="driver-empty" style={{ margin: 0 }}>Page {safeTrackingPage} of {trackingPageCount} · 12 per page</span>
          <button type="button" className="admin-button admin-button--outline" disabled={safeTrackingPage >= trackingPageCount} onClick={() => setTrackingPage(p => Math.min(trackingPageCount, p + 1))}>Next</button>
        </div>}
      </section>}

      {activeTab === 'drivers' && <>
        <section className="admin-panel driver-panel driver-simple-panel">
          <div className="admin-panel-heading driver-panel-heading"><div><h2>Give a customer driver access</h2><p>Search a customer and enable or disable driver applications for that account.</p></div><Users size={22}/></div>
          <div className="driver-access-fields">
            <label htmlFor="driver-customer-search">Search customer</label>
            <input id="driver-customer-search" className="driver-control" value={customerSearch} onChange={e => setCustomerSearch(e.target.value)} placeholder="Name, email or phone"/>
            <label htmlFor="driver-customer-select">Choose customer</label>
            <select id="driver-customer-select" className="driver-control" value={selectedCustomer} onChange={e => setSelectedCustomer(e.target.value)}>
              <option value="">Select customer</option>{filteredCustomers.map(c => <option key={c.user_id} value={c.user_id}>{c.full_name || 'Customer'} — {c.email}{c.driver_enabled ? ' (Enabled)' : ''}</option>)}
            </select>
            {selected && <div className="driver-customer-access"><div><strong>{selected.full_name || 'Customer'}</strong><p>{selected.email}{selected.phone ? ' · ' + selected.phone : ''}</p><span className={selected.driver_enabled ? 'admin-status admin-status--success' : 'admin-status'}>{selected.driver_enabled ? 'Driver access enabled' : 'Driver access disabled'}</span></div><button className={selected.driver_enabled ? 'admin-button admin-button--danger' : 'admin-button'} disabled={busy} onClick={() => void setCustomerAccess(selected)}>{selected.driver_enabled ? 'Disable access' : 'Enable access'}</button></div>}
          </div>
        </section>
        <section className="admin-panel driver-panel driver-simple-panel">
          <div className="admin-panel-heading driver-panel-heading"><div><h2>Driver applications</h2><p>Open a profile to inspect verification documents and record a review decision.</p></div><ShieldCheck size={22}/></div>
          <div className="admin-table-wrap driver-table-wrap"><table className="admin-table driver-table"><thead><tr><th>Applicant</th><th>Address</th><th>Documents</th><th>Vehicle</th><th>Company</th><th>Status &amp; review</th></tr></thead>
            <tbody>{applications.map(app => <tr key={app.id}>
              <td><strong>{app.full_name}</strong><br/><small>{app.phone}</small></td>
              <td>{app.current_address || '—'}</td>
              <td className="driver-actions"><button type="button" className="admin-button admin-button--outline" onClick={() => { setApplicationDetailTab('documents'); setSelectedApplicationId(app.id) }}>Open documents</button></td>
              <td>{statusLabel(app.vehicle_type)}</td>
              <td>{app.company_name || 'Not set'}</td>
              <td><span className={statusClass(app.status)}>{statusLabel(app.status)}</span><div className="driver-review-actions"><button type="button" className="admin-button admin-button--outline" onClick={() => { setApplicationDetailTab('review'); setSelectedApplicationId(app.id) }}>Open review</button></div></td>
            </tr>)}</tbody></table></div>
          {applications.length === 0 && <p className="driver-empty">No driver applications yet.</p>}
        </section>
        {selectedApplication && <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedApplicationId(null) }}>
          <section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="driver-application-title">
            <div className="admin-panel-heading"><div><p className="admin-kicker">Driver application</p><h3 id="driver-application-title">{selectedApplication.full_name}</h3><p className="admin-copy">Applied {new Date(selectedApplication.created_at).toLocaleDateString()}</p></div><button type="button" className="admin-icon-button" aria-label="Close driver application" onClick={() => setSelectedApplicationId(null)}><X size={17}/></button></div>
            <div className="admin-profile-summary">
              <div><p className="admin-kicker">Profile summary</p><strong>{selectedApplication.full_name}</strong><small>{selectedApplication.phone || 'No phone'} · {selectedApplication.current_address || 'No address provided'}</small></div>
              <div><span className={statusClass(selectedApplication.status)}>{statusLabel(selectedApplication.status)}</span><small>Vehicle: {statusLabel(selectedApplication.vehicle_type)}</small></div>
            </div>
            <div className="admin-detail-tabs" role="tablist" aria-label="Driver application details">{applicationTabs.map((tab) => <button key={tab.id} type="button" role="tab" aria-selected={applicationDetailTab === tab.id} className={applicationDetailTab === tab.id ? 'is-active' : ''} onClick={() => setApplicationDetailTab(tab.id)}>{tab.label}</button>)}</div>
            {applicationDetailTab === 'profile' && <div className="admin-detail-panel"><p><strong>Company name</strong></p><div className="driver-company-field"><input className="driver-control" aria-label="Driver company name" value={companyNames[selectedApplication.id] ?? ''} onChange={(event) => setCompanyNames((values) => ({ ...values, [selectedApplication.id]: event.target.value }))} placeholder="Optional" maxLength={160}/><button type="button" className="admin-button admin-button--outline" disabled={busy} onClick={() => void saveCompanyName(selectedApplication)}><Save size={14}/> Save company</button></div><p className="admin-copy">Admin-only field. The driver sees the saved name on assignment records.</p></div>}
            {applicationDetailTab === 'documents' && <div className="admin-detail-panel"><p className="admin-copy">Verification documents are private. Signed links expire after five minutes.</p><div className="driver-review-actions"><button type="button" className="admin-button admin-button--outline" disabled={!selectedApplication.cnic_front_path} onClick={() => void openDriverDocument(selectedApplication.cnic_front_path)}>View CNIC front</button><button type="button" className="admin-button admin-button--outline" disabled={!selectedApplication.cnic_back_path} onClick={() => void openDriverDocument(selectedApplication.cnic_back_path)}>View CNIC back</button><button type="button" className="admin-button admin-button--outline" disabled={!selectedApplication.vehicle_plate_image_path} onClick={() => void openDriverDocument(selectedApplication.vehicle_plate_image_path)}>View number plate</button></div></div>}
            {applicationDetailTab === 'review' && <div className="admin-detail-panel"><p><strong>Verification decision</strong></p><label className="admin-form-field">Admin note (optional)<textarea className="driver-control" rows={3} value={notes[selectedApplication.id] ?? ''} onChange={(event) => setNotes((values) => ({ ...values, [selectedApplication.id]: event.target.value }))} placeholder="Reason or context for this decision"/></label><div className="driver-review-actions"><button type="button" className="admin-button" disabled={busy || selectedApplication.status === 'approved'} onClick={() => void reviewApplication(selectedApplication, 'approve')}><Check size={14}/> Approve driver</button><button type="button" className="admin-button admin-button--outline" disabled={busy} onClick={() => void reviewApplication(selectedApplication, 'reject')}><X size={14}/> Reject application</button><button type="button" className="admin-button admin-button--danger" disabled={busy} onClick={() => void reviewApplication(selectedApplication, 'suspend')}>Suspend driver</button></div></div>}
          </section>
        </div>}
      </>}

      {activeTab === 'cash' && <section className="admin-panel driver-panel driver-simple-panel">
        <div className="admin-section-heading"><div><h2>COD cash reconciliation</h2><p>Compare cash the driver collected with cash physically received by JTBazar.</p></div><ShieldCheck size={22}/></div>
        <div className="admin-table-wrap driver-table-wrap"><table className="admin-table driver-table">
          <thead><tr><th>Order</th><th>Customer / driver</th><th>Order total</th><th>Driver collected</th><th>Received by admin</th><th>Status</th><th>Proof / action</th></tr></thead>
          <tbody>{cashRows.map(row => <tr key={row.assignment_id}>
            <td><strong>{row.order_number}</strong>{row.order_type === 'manual' ? <small>Manual Order</small> : null}</td><td>{row.customer_name}<br/><small>{row.driver_name}</small></td>
            <td>PKR {Number(row.order_total).toLocaleString()}</td><td>{row.collected_amount == null ? 'Not recorded' : 'PKR ' + Number(row.collected_amount).toLocaleString()}</td>
            <td>{row.reconciled_amount == null ? 'Not received' : 'PKR ' + Number(row.reconciled_amount).toLocaleString()}</td>
            <td><span className={statusClass(row.reconciled_at ? 'reconciled' : row.collected_amount == null ? 'awaiting_driver' : 'cash_pending')}>{row.reconciled_at ? 'Reconciled' : row.collected_amount == null ? 'Awaiting driver' : 'Cash pending'}</span>{row.reconciliation_note ? <small><br/>{row.reconciliation_note}</small> : null}</td>
            <td><div className="driver-review-actions"><button className="admin-button admin-button--outline" onClick={() => void openDeliveryProof(row)}><FileImage size={14}/> Proof</button>{row.collected_amount != null && !row.reconciled_at ? <button className="admin-button" disabled={busy} onClick={() => void reconcileCash(row)}><Save size={14}/> Reconcile</button> : null}</div></td>
          </tr>)}</tbody></table></div>
        {cashRows.length === 0 && <p className="driver-empty">No COD cash collections yet.</p>}
      </section>}

      {loading && <p>Loading delivery information…</p>}
    </main>
  )
}
