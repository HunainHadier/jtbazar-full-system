import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock3,
  ExternalLink,
  Pencil,
  ShieldCheck,
  Store,
  X,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { useI18n } from '../i18n/LocaleContext'
import { usePageMeta } from '../hooks/usePageMeta'
import { useFreshSellerAccount } from '../hooks/useFreshSellerAccount'
import { geocodePostalAddress } from '../services/account/reverseGeocodeService'
import { LoadingState } from '../components/common/States'
import { getVendorDashboardUrl } from '../config/vendor'
import { isValidPakistaniMobile, normalizePakistaniMobile } from '../utils/contactValidation'
import {
  applyAsSeller,
  getOwnSellerDocumentUrls,
  removeVendorDocument,
  resubmitSellerApplication,
  updateOwnShop,
  uploadVendorCnicImage,
  type SellerProfile,
} from '../services/marketplace/vendorService'

const BUSINESS_TYPES = ['individual_seller', 'retail_store', 'restaurant', 'grocery_store', 'bakery', 'cafe'] as const
type BusinessType = (typeof BUSINESS_TYPES)[number]

// The existing seller verification schema requires coordinates for every
// pending application. The simplified form asks only for one address, so a
// lookup is attempted and this neutral country-level fallback keeps submission
// possible when the geocoder is unavailable. Public map visibility stays off.
const FALLBACK_SHOP_POINT = { latitude: 30.3753, longitude: 69.3451 }

function SignInForVendor() {
  const location = useLocation()
  const returnTo = `${location.pathname}${location.search}${location.hash}`
  return <Navigate to={`/login?redirect=${encodeURIComponent(returnTo)}`} replace state={{ from: returnTo }} />
}

function VendorGate({ children }: { children: React.ReactNode }) {
  const { user, loading, configured } = useAuth()
  if (loading) return <LoadingState label="Loading your seller account…" />
  if (!configured || !user) return <SignInForVendor />
  return <>{children}</>
}

function StatusBadge({ status }: { status: string }) {
  const { t } = useI18n()
  const normalized = (status || '').toLowerCase()
  let modifier = 'vendor-badge--hidden'
  let icon = <span className="vendor-pill__dot" aria-hidden="true" />

  if (normalized === 'approved') {
    modifier = 'vendor-badge--approved'
    icon = <CheckCircle2 size={12} aria-hidden="true" />
  } else if (normalized === 'pending' || normalized === 'under_review') {
    modifier = 'vendor-badge--pending'
    icon = <Clock3 size={12} aria-hidden="true" />
  } else if (normalized === 'rejected' || normalized === 'suspended') {
    modifier = 'vendor-badge--rejected'
    icon = <AlertCircle size={12} aria-hidden="true" />
  }

  return (
    <span className={`vendor-badge vendor-status__badge vendor-status__badge--${normalized} ${modifier}`}>
      {icon}
      <span>{t(normalized.replace(/_/g, ' '))}</span>
    </span>
  )
}

function VendorStatusCard({ profile, onEdit }: { profile: SellerProfile; onEdit?: () => void }) {
  const { t } = useI18n()
  const rejected = profile.status === 'rejected'
  const pending = profile.status === 'pending'
  return <section className="page-shell info-page">
    <header className="info-page__heading">
      <span className="eyebrow">{t('Seller application')}</span>
      <h1>{profile.shop_name} <em>{t(pending ? 'Application under review' : profile.status)}.</em></h1>
      <p>{pending ? t('Your application is in process. Our marketplace team is verifying your shop details.') : t('Your application needs attention before seller tools can be enabled.')}</p>
    </header>
    <div className={`placeholder-panel vendor-status${pending ? ' vendor-status--pending' : ''}`}>
      {pending ? <>
        <div className="vendor-status__hero">
          <div className="vendor-status__hero-icon"><Clock3 size={30} strokeWidth={1.7} /></div>
          <StatusBadge status="pending" />
          <h2>{t('Application under review')}</h2>
          <p>{t('Thank you for applying to become a JTBazar seller. Your application has been received and is currently being verified by our marketplace team.')}</p>
        </div>
        <div className="vendor-status__steps" aria-label={t('Application progress')}>
          <div className="vendor-status__step is-complete"><span><CheckCircle2 size={17} /></span><div><strong>{t('Application received')}</strong><small>{t('Your shop details have been submitted successfully.')}</small></div></div>
          <div className="vendor-status__step is-current"><span><Clock3 size={17} /></span><div><strong>{t('Verification in progress')}</strong><small>{t('Our marketplace team is reviewing your shop information.')}</small></div></div>
          <div className="vendor-status__step"><span><Store size={17} /></span><div><strong>{t('Seller access')}</strong><small>{t('We will email you when your seller dashboard is ready.')}</small></div></div>
        </div>
        <div className="vendor-status__notice"><ShieldCheck size={19} /><p>{t('If we need any additional information or your application is not approved, we will notify you by email.')}</p></div>
      </> : <StatusBadge status={profile.status} />}
      {rejected && profile.rejection_reason && <p><strong>{t('Review note')}:</strong> {profile.rejection_reason}</p>}
      <div className="vendor-status__submitted"><span>{t('Submitted')}</span><strong>{new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date(profile.created_at))}</strong></div>
      <div className="vendor-status__actions">
        {onEdit && !profile.vendor_locked && <button type="button" className="button button--outline" onClick={onEdit}><Pencil size={15} /> {t(rejected ? 'Correct application' : 'Update application details')}</button>}
        <Link className="text-link" to="/account">{t('Back to account')}</Link>
      </div>
    </div>
  </section>
}

function AccountSuspensionNotice({ reason }: { reason: string | null }) {
  const { t } = useI18n()
  return <section className="page-shell"><div className="placeholder-panel vendor-status vendor-suspension-notice" role="status"><span className="vendor-status__badge vendor-status__badge--suspended">{t('Account suspended')}</span><h2>{t('Seller access is suspended')}</h2><p>{t('Your account is suspended, so seller applications and vendor tools are unavailable.')}</p>{reason && <p><strong>{t('Reason')}:</strong> {reason}</p>}<Link className="text-link" to="/contact">{t('Contact marketplace support')} <ArrowRight size={15} /></Link></div></section>
}

function VendorDashboardEntry({ profile }: { profile: SellerProfile }) {
  const { t } = useI18n()
  const dashboardUrl = getVendorDashboardUrl()
  return <section className="page-shell info-page">
    <header className="info-page__heading">
      <span className="eyebrow">{t('Seller account')}</span>
      <h1>{profile.shop_name} <em>{t('is approved.')}</em></h1>
      <p>{t('Your seller account is active. Use the vendor dashboard to manage products, stock, orders and shop settings.')}</p>
    </header>
    <div className={`placeholder-panel vendor-status vendor-status--approved ${dashboardUrl ? 'vendor-status--ready' : 'vendor-status--unconfigured'}`} role="status">
      <div className="vendor-status__hero">
        <span className="vendor-status__hero-icon"><CheckCircle2 size={34} /></span>
        <StatusBadge status="approved" />
        <h2>{dashboardUrl ? t('Your vendor dashboard is ready.') : t('Vendor dashboard is temporarily unavailable')}</h2>
        <p>{dashboardUrl
          ? t('The vendor dashboard opens in a separate secure tab. Your JTBazar password is never added to the link.')
          : t('Your seller account is approved, but the dashboard link has not been configured yet. Contact marketplace support and we will connect it for you.')}</p>
      </div>
      <div className="vendor-status__dashboard">
        <div className="vendor-status__dashboard-copy">
          <span className="vendor-status__dashboard-kicker"><Store size={14} /> {t('Vendor Center')}</span>
          <h3>{dashboardUrl ? t('Manage your marketplace shop') : t('Dashboard access is pending setup')}</h3>
          <p>{dashboardUrl
            ? t('Products, inventory, live orders, promotions and shop settings are available in your secure vendor dashboard.')
            : t('Your approval is saved. Nothing else is required from you; the secure dashboard link is added by the marketplace team.')}</p>
        </div>
        <div className="vendor-status__actions">
          {dashboardUrl
            ? <><a className="button button--dark" href={dashboardUrl} target="_blank" rel="noopener noreferrer">{t('Open vendor dashboard')} <ExternalLink size={15} /></a><Link className="text-link" to="/account">{t('Back to account')}</Link></>
            : <><Link className="button button--dark" to="/contact">{t('Contact marketplace support')} <ArrowRight size={15} /></Link><Link className="text-link" to="/account">{t('Back to account')}</Link></>}
        </div>
      </div>
      <div className="vendor-status__note"><ShieldCheck size={16} /><p>{t('Dashboard links never contain access tokens, refresh tokens or passwords. Approved sellers only.')}</p></div>
    </div>
  </section>
}

function sameAddress(first: string, second: string) {
  return first.trim().replace(/\s+/g, ' ').toLowerCase() === second.trim().replace(/\s+/g, ' ').toLowerCase()
}

async function resolveShopPoint(address: string, profile: SellerProfile | null) {
  const previousAddress = profile?.complete_address ?? profile?.current_address ?? profile?.shop_location_text ?? ''
  if (profile?.shop_lat != null && profile?.shop_lng != null && sameAddress(address, previousAddress)) {
    return { latitude: Number(profile.shop_lat), longitude: Number(profile.shop_lng) }
  }
  try {
    const query = /pakistan/i.test(address) ? address : `${address}, Pakistan`
    const point = await geocodePostalAddress(query)
    if (point) return point
  } catch {
    // Address lookup is best effort; the address text is still sent for review.
  }
  if (profile?.shop_lat != null && profile?.shop_lng != null) {
    return { latitude: Number(profile.shop_lat), longitude: Number(profile.shop_lng) }
  }
  return FALLBACK_SHOP_POINT
}

function ShopForm({ profile, onSaved, selectedVendorType }: { profile: SellerProfile | null; onSaved: (profile: SellerProfile) => void; selectedVendorType: 'ecommerce' | 'home_food' }) {
  const { t } = useI18n()
  const { user } = useAuth()
  const { push } = useToast()
  const accountEmail = (user?.email ?? '').trim().toLowerCase()
  const [saving, setSaving] = useState(false)
  const [cnicFront, setCnicFront] = useState<File | null>(null)
  const [cnicBack, setCnicBack] = useState<File | null>(null)
  const [showPrivacyNotice, setShowPrivacyNotice] = useState(false)
  const [existingDocuments, setExistingDocuments] = useState<{ cnicFront: string | null; cnicBack: string | null; verification: string | null }>({ cnicFront: null, cnicBack: null, verification: null })

  useEffect(() => {
    if (!showPrivacyNotice) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setShowPrivacyNotice(false) }
    window.addEventListener('keydown', closeOnEscape)
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', closeOnEscape) }
  }, [showPrivacyNotice])

  useEffect(() => {
    let active = true
    if (!profile) { setExistingDocuments({ cnicFront: null, cnicBack: null, verification: null }); return }
    getOwnSellerDocumentUrls({ cnicFront: profile.cnic_front_path, cnicBack: profile.cnic_back_path, verification: profile.document_path })
      .then((urls) => { if (active) setExistingDocuments(urls) })
      .catch(() => { if (active) setExistingDocuments({ cnicFront: null, cnicBack: null, verification: null }) })
    return () => { active = false }
  }, [profile?.cnic_front_path, profile?.cnic_back_path, profile?.document_path])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const shopName = String(data.get('shop_name') ?? '').trim()
    const businessType = String(data.get('business_type') ?? '').trim() as BusinessType
    const ownerFullName = String(data.get('owner_full_name') ?? '').trim()
    const phone = String(data.get('phone') ?? '').trim()
    const cnicNumber = String(data.get('cnic_number') ?? '').replace(/\D/g, '')
    const address = String(data.get('shop_address') ?? '').trim()
    const descriptionInput = String(data.get('description') ?? '').trim()

    if (!accountEmail) { push(t('Your account does not have an email address. Add and verify an email before applying.'), 'error'); return }
    if (shopName.length < 2) { push(t('Enter a shop name of at least two characters.'), 'error'); return }
    if (!BUSINESS_TYPES.includes(businessType)) { push(t('Choose the category that best describes what you sell.'), 'error'); return }
    if (ownerFullName.length < 3) { push(t('Enter the owner name exactly as printed on the CNIC.'), 'error'); return }
    if (!isValidPakistaniMobile(phone)) { push(t('Enter a phone number like 03001234567 or +923001234567.'), 'error'); return }
    if (!/^\d{13}$/.test(cnicNumber)) { push(t('Enter the 13-digit CNIC number without dashes.'), 'error'); return }
    if ((!profile?.cnic_front_path && !cnicFront) || (!profile?.cnic_back_path && !cnicBack)) { push(t('Add clear photos of the front and back of your CNIC.'), 'error'); return }
    if (address.length < 10) { push(t('Enter one complete shop or pickup address with shop number, street, area and city.'), 'error'); return }
    if (descriptionInput && descriptionInput.length < 10) { push(t('Add a little more shop description, or leave it blank.'), 'error'); return }

    const description = descriptionInput || `Products and orders from ${shopName} on JTBazar.`
    const slug = profile?.slug || `${shopName.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'jtbazar-shop'}-${crypto.randomUUID().replace(/-/g, '').slice(0, 6)}`
    const vendorType = selectedVendorType

    setSaving(true)
    let uploadedCnicFront: string | null = null
    let uploadedCnicBack: string | null = null
    let committed = false
    try {
      if (cnicFront) uploadedCnicFront = await uploadVendorCnicImage(cnicFront, 'cnic-front')
      if (cnicBack) uploadedCnicBack = await uploadVendorCnicImage(cnicBack, 'cnic-back')
      const point = await resolveShopPoint(address, profile)
      const shared = {
        shop_name: shopName,
        slug,
        description,
        contact_email: accountEmail,
        phone: normalizePakistaniMobile(phone),
        vendor_type: vendorType,
        business_type: businessType,
        owner_full_name: ownerFullName,
        cnic_number: cnicNumber,
        cnic_front_path: uploadedCnicFront ?? profile?.cnic_front_path ?? null,
        cnic_back_path: uploadedCnicBack ?? profile?.cnic_back_path ?? null,
        current_address: address,
        complete_address: address,
        shop_location_text: address,
        shop_lat: point.latitude,
        shop_lng: point.longitude,
      }

      if (!profile) {
        const saved = await applyAsSeller({
          ...shared,
          shop_location_label: address.slice(0, 120),
          show_shop_on_map: false,
          // The existing pending-application constraint requires a third
          // document path. The CNIC front is reused as the identity document.
          document_path: uploadedCnicFront,
        })
        committed = true
        push(t('Application submitted for review.'), 'success')
        onSaved(saved)
      } else {
        const saved = await updateOwnShop({
          ...shared,
          shop_location_label: profile.shop_location_label || address.slice(0, 120),
          show_shop_on_map: profile.show_shop_on_map,
          shop_image_url: profile.shop_image_url,
          document_path: profile.document_path ?? uploadedCnicFront ?? profile.cnic_front_path ?? null,
        })
        committed = true
        if (profile.status === 'rejected') {
          const resubmitted = await resubmitSellerApplication()
          push(t('Application resubmitted for review.'), 'success')
          onSaved(resubmitted)
        } else {
          push(t('Application details updated.'), 'success')
          onSaved(saved)
        }
      }
      setCnicFront(null)
      setCnicBack(null)
      form.reset()
    } catch (cause) {
      if (!committed) {
        if (uploadedCnicFront) await removeVendorDocument(uploadedCnicFront).catch(() => undefined)
        if (uploadedCnicBack) await removeVendorDocument(uploadedCnicBack).catch(() => undefined)
      }
      push(cause instanceof Error ? cause.message : t('Your application could not be saved. Please try again.'), 'error')
    } finally {
      setSaving(false)
    }
  }

  return <form className="placeholder-panel vendor-form" noValidate onSubmit={submit}>
    <div className="vendor-form__intro">
      <div>
        <span className="vendor-form__eyebrow">{t('JTBazar seller application')}</span>
        <h2>{t(profile?.status === 'rejected' ? 'Correct and resubmit' : profile ? 'Update your application' : 'Apply to open a shop')}</h2>
        <p>{t('Enter your real shop and owner details. Fields marked * are required. Your CNIC images stay private and are reviewed only by marketplace administrators.')}</p>
      </div>
      <button type="button" className="vendor-business-info-button" onClick={() => setShowPrivacyNotice(true)} aria-label={t('Open privacy notice')}><span className="vendor-business-info-button__icon"><ShieldCheck size={15} /></span><span>{t('Privacy notice')}</span></button>
    </div>

    {profile?.status === 'rejected' && profile.rejection_reason && <div className="vendor-status__notice" role="status"><AlertCircle size={19} /><p><strong>{t('Review note')}:</strong> {profile.rejection_reason}</p></div>}

    <section className="vendor-form__section" aria-labelledby="shop-details-heading">
      <h3 className="vendor-settings-section-title" id="shop-details-heading">{t('Shop details')}</h3>
      <div className="form-field"><label htmlFor="shop_name">{t('Shop name')} <span>*</span></label><input id="shop_name" name="shop_name" required minLength={2} maxLength={160} defaultValue={profile?.shop_name ?? ''} placeholder={t('e.g. Al Madina Traders')} /><p className="form-help">{t('Use the name customers know your shop by. A public shop link is created automatically.')}</p></div>
      <input type="hidden" name="business_type" value={selectedVendorType === 'home_food' ? 'restaurant' : 'individual_seller'} />
      <div className="form-field form-field--wide"><label htmlFor="description">{t('Shop description')} <span className="vendor-optional">{t('Optional')}</span></label><textarea id="description" name="description" rows={3} maxLength={2000} defaultValue={profile?.description ?? ''} placeholder={t('A short note about your products and how you prepare orders.')} /><p className="form-help">{t('You can leave this blank. A simple description will be created for you.')}</p></div>
    </section>

    <section className="vendor-form__section" aria-labelledby="owner-heading">
      <h3 className="vendor-settings-section-title" id="owner-heading">{t('Owner and contact details')}</h3>
      <div className="form-field"><label htmlFor="owner_full_name">{t('Owner full name')} <span>*</span></label><input id="owner_full_name" name="owner_full_name" required minLength={3} maxLength={160} defaultValue={profile?.owner_full_name ?? ''} placeholder={t('Exactly as printed on the CNIC')} /></div>
      <div className="form-field"><label htmlFor="phone">{t('Contact phone')} <span>*</span></label><input id="phone" name="phone" type="tel" required maxLength={13} defaultValue={profile?.phone ?? ''} placeholder={t('03001234567')} /><p className="form-help">{t('Use a number customers and JTBazar support can reach.')}</p></div>
      <div className="form-field"><label htmlFor="contact_email">{t('Account email')}</label><input id="contact_email" type="email" value={user?.email ?? ''} readOnly aria-readonly="true" /><p className="form-help">{t('This is the verified email of your signed-in JTBazar account.')}</p></div>
      <div className="form-field"><label htmlFor="cnic_number">{t('CNIC number')} <span>*</span></label><input id="cnic_number" name="cnic_number" required inputMode="numeric" maxLength={13} pattern="[0-9]{13}" defaultValue={profile?.cnic_number ?? ''} placeholder={t('13 digits without dashes')} /></div>
    </section>

    <section className="vendor-form__section" aria-labelledby="address-heading">
      <h3 className="vendor-settings-section-title" id="address-heading">{t('Shop or pickup address')}</h3>
      <div className="form-field form-field--wide"><label htmlFor="shop_address">{t('Complete shop or pickup address')} <span>*</span></label><textarea id="shop_address" name="shop_address" required minLength={10} maxLength={500} rows={3} defaultValue={profile?.complete_address ?? profile?.current_address ?? profile?.shop_location_text ?? ''} placeholder={t('Shop number, street, area, city and nearest landmark')} /><p className="form-help">{t('Enter one complete address. This is used for verification and order pickup.')}</p></div>
    </section>

    <section className="vendor-form__section" aria-labelledby="cnic-heading">
      <h3 className="vendor-settings-section-title" id="cnic-heading">{t('CNIC verification')}</h3>
      <p className="form-help">{t('Add clear photos. Make sure the CNIC number and owner name are readable.')}</p>
      <div className="form-field form-field--wide"><label htmlFor="cnic-front">{t('CNIC front photo')} <span>*</span></label>{existingDocuments.cnicFront && <div className="vendor-document-preview"><img src={existingDocuments.cnicFront} alt={t('Saved CNIC front')} /><p className="form-help"><a href={existingDocuments.cnicFront} target="_blank" rel="noreferrer">{t('Open saved CNIC front')}</a></p></div>}<input id="cnic-front" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setCnicFront(event.target.files?.[0] ?? null)} /><p className="form-help">{profile?.cnic_front_path ? t('A CNIC front photo is already saved. Choose a new file only if you want to replace it.') : t('JPG, PNG or WebP up to 10 MB.')}</p></div>
      <div className="form-field form-field--wide"><label htmlFor="cnic-back">{t('CNIC back photo')} <span>*</span></label>{existingDocuments.cnicBack && <div className="vendor-document-preview"><img src={existingDocuments.cnicBack} alt={t('Saved CNIC back')} /><p className="form-help"><a href={existingDocuments.cnicBack} target="_blank" rel="noreferrer">{t('Open saved CNIC back')}</a></p></div>}<input id="cnic-back" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setCnicBack(event.target.files?.[0] ?? null)} /><p className="form-help">{profile?.cnic_back_path ? t('A CNIC back photo is already saved. Choose a new file only if you want to replace it.') : t('JPG, PNG or WebP up to 10 MB.')}</p></div>
    </section>

    <div className="vendor-form__actions">
      <button type="submit" className="button button--dark" disabled={saving}>{saving ? t('Saving…') : t(profile?.status === 'rejected' ? 'Resubmit for review' : profile ? 'Save application details' : 'Submit application')}</button>
      <Link className="text-link" to="/account">{t('Back to account')}</Link>
    </div>

    {showPrivacyNotice && <div className="vendor-privacy-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowPrivacyNotice(false) }}>
      <section className="vendor-privacy-modal" role="dialog" aria-modal="true" aria-labelledby="vendor-privacy-modal-title">
        <header className="vendor-privacy-modal__header">
          <div><span><ShieldCheck size={17} /> {t('Seller information')}</span><h2 id="vendor-privacy-modal-title">{t('Privacy notice')}</h2></div>
          <button type="button" className="vendor-privacy-modal__close" onClick={() => setShowPrivacyNotice(false)} aria-label={t('Close privacy notice')}><X size={19} /></button>
        </header>
        <div className="vendor-privacy-modal__content">
          <p>{t('We collect your owner name, contact details, shop address, CNIC number and CNIC images only to verify seller identity, protect the marketplace from fraud, secure vendor accounts and handle disputes or legal requests.')}</p>
          <p>{t('CNIC documents are stored in a private storage area and are available only to authorised JTBazar marketplace administrators. Document links expire after 5 minutes. We do not sell CNIC information or show it to other vendors.')}</p>
          <p>{t('Questions or a privacy request? Contact JTBazar support from your account.')}</p>
        </div>
        <footer className="vendor-privacy-modal__footer"><button type="button" className="button button--dark" onClick={() => setShowPrivacyNotice(false)}>{t('Close')}</button></footer>
      </section>
    </div>}
  </form>
}

export function VendorEntryPage() {
  const { t } = useI18n()
  const { user, loading: authLoading } = useAuth()
  const { profile, suspensionReason: accountSuspensionReason, loading, profileError, refresh } = useFreshSellerAccount(user ?? null)
  usePageMeta(t('Vendor dashboard'), t('Open your JTBazar seller dashboard.'))

  if (authLoading) return <LoadingState label="Checking your account…" />
  if (!user) return <SignInForVendor />
  if (loading) return <LoadingState label="Checking your seller account…" />
  if (profileError) return <section className="page-shell"><div className="placeholder-panel vendor-status" role="alert"><h2>{t('Could not load your seller application')}</h2><p>{t('Please try again. Your application form will stay closed until we can confirm its status.')}</p><button type="button" className="button button--dark" onClick={() => void refresh()}>{t('Try again')}</button></div></section>
  if (accountSuspensionReason) return <VendorGate><AccountSuspensionNotice reason={accountSuspensionReason} /></VendorGate>
  if (profile?.status === 'suspended' || profile?.vendor_locked) return <VendorGate><AccountSuspensionNotice reason={profile.vendor_lock_reason || profile.rejection_reason} /></VendorGate>
  if (profile?.status === 'approved') return <VendorGate><VendorDashboardEntry profile={profile} /></VendorGate>
  return <Navigate to="/vendor/apply" replace />
}

export function VendorApplicationPage() {
  const { t } = useI18n()
  const { user, loading: authLoading } = useAuth()
  const { profile, suspensionReason: accountSuspensionReason, loading, profileError, refresh } = useFreshSellerAccount(user ?? null)
  const [editing, setEditing] = useState(false)
  const [selectedVendorType, setSelectedVendorType] = useState<'ecommerce' | 'home_food' | null>(null)
  const editInitializedForUser = useRef<string | null>(null)
  usePageMeta(t('Seller application'), t('Apply to sell on JTBazar.'))

  useEffect(() => {
    if (authLoading || !user || loading || profileError || editInitializedForUser.current === user.id) return
    editInitializedForUser.current = user.id
    setEditing(Boolean(profile))
  }, [authLoading, user?.id, profile, loading, profileError])

  useEffect(() => {
    if (profile && selectedVendorType === null) {
      const isFood = profile.vendor_type === 'home_food' || ['restaurant', 'bakery', 'cafe', 'grocery_store'].includes(profile.business_type)
      setSelectedVendorType(isFood ? 'home_food' : 'ecommerce')
    }
  }, [profile, selectedVendorType])

  if (authLoading) return <LoadingState label="Checking your account…" />
  if (!user) return <SignInForVendor />
  if (loading) return <LoadingState label="Loading seller application…" />
  if (profileError) return <VendorGate><section className="page-shell"><div className="placeholder-panel vendor-status" role="alert"><h2>{t('Could not load your seller application')}</h2><p>{t('Please try again. Your application form will stay closed until we can confirm its status.')}</p><button type="button" className="button button--dark" onClick={() => void refresh()}>{t('Try again')}</button></div></section></VendorGate>
  if (accountSuspensionReason) return <VendorGate><AccountSuspensionNotice reason={accountSuspensionReason} /></VendorGate>
  if (profile?.status === 'suspended' || profile?.vendor_locked) return <VendorGate><AccountSuspensionNotice reason={profile.vendor_lock_reason || profile.rejection_reason} /></VendorGate>
  if (profile?.status === 'approved') return <Navigate to="/vendor" replace />
  if (profile && !editing) {
    return <VendorGate><VendorStatusCard profile={profile} onEdit={() => setEditing(true)} /></VendorGate>
  }

  if (!profile && !selectedVendorType) return <VendorGate><section className="page-shell info-page vendor-type-page">
    <header className="info-page__heading"><span className="eyebrow">JTBazar Partner Network</span><h1>{t('Choose your')} <em>{t('business type.')}</em></h1><p>{t('Select the kind of shop you want to open. We will tailor your seller application to your business.')}</p></header>
    <div className="vendor-type-grid">
      <button type="button" className="vendor-type-card vendor-type-card--food" onClick={() => { setSelectedVendorType('home_food'); setEditing(true) }}>
        <img src="https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=1000&q=85" alt="Freshly prepared restaurant food" />
        <span className="vendor-type-card__overlay"><small>FOOD & HOSPITALITY</small><strong>{t('Food / Restaurant')}</strong><span>{t('List meals, snacks, bakery items and freshly prepared food.')}</span><b>{t('Continue with food')} <ArrowRight size={17}/></b></span>
      </button>
      <button type="button" className="vendor-type-card vendor-type-card--ecommerce" onClick={() => { setSelectedVendorType('ecommerce'); setEditing(true) }}>
        <img src="https://images.unsplash.com/photo-1472851294608-062f824d29cc?auto=format&fit=crop&w=1000&q=85" alt="Modern retail shopping store" />
        <span className="vendor-type-card__overlay"><small>ONLINE MARKETPLACE</small><strong>{t('E-commerce')}</strong><span>{t('Sell fashion, beauty, electronics, home and everyday products.')}</span><b>{t('Continue with e-commerce')} <ArrowRight size={17}/></b></span>
      </button>
    </div>
  </section></VendorGate>

  return <VendorGate><section className="page-shell info-page">
    {!profile && <header className="info-page__heading"><span className="eyebrow">JTBazar</span><h1>{t('Apply to open a')} <em>{t('shop.')}</em></h1><p>{t('Submit your shop details for review. Approval is required before listings and order tools are enabled.')}</p></header>}
    {profile && <header className="info-page__heading"><span className="eyebrow">{t('Seller application')}</span><h1>{t('Update your')} <em>{t('application.')}</em></h1><p>{t('Keep your shop, owner and CNIC details current. A rejected application is sent back for review when you save.')}</p></header>}
    <ShopForm profile={profile} selectedVendorType={selectedVendorType ?? 'ecommerce'} onSaved={() => { setEditing(false); void refresh() }} />
    {profile && <button type="button" className="text-button vendor-cancel-edit" onClick={() => setEditing(false)}><X size={14} /> {t('Cancel')}</button>}
  </section></VendorGate>
}
