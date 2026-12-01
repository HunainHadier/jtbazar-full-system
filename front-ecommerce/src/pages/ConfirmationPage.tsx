import { useEffect, useState } from 'react'
import { AlertCircle, ArrowRight, Clock3, PackageCheck, PhoneCall, ShieldCheck, XCircle } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { LoadingState } from '../components/common/States'
import { useAuth } from '../contexts/AuthContext'
import { usePageMeta } from '../hooks/usePageMeta'
import { useI18n } from '../i18n/LocaleContext'
import { getMyOrderByNumber } from '../services/orders/orderService'
import type { OrderRecord } from '../types/order'
import { toUserErrorMessage } from '../utils/errorMessage'
import { formatPKR } from '../utils/money'

type ConfirmationState = 'loading' | 'found' | 'missing' | 'unverified'

export function ConfirmationPage() {
  const { t } = useI18n()
  const { user, loading: authLoading } = useAuth()
  const { orderNumber = '' } = useParams()
  usePageMeta(t('Order details'), t('Check the current status of your JTBazar order.'))
  const [order, setOrder] = useState<OrderRecord | null>(null)
  const [state, setState] = useState<ConfirmationState>('loading')
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    if (authLoading) { setState('loading'); return () => { active = false } }
    if (!orderNumber || !user) {
      setLoadError(null)
      setState(orderNumber ? 'unverified' : 'missing')
      return () => { active = false }
    }
    setState('loading')
    void getMyOrderByNumber(orderNumber).then((row) => {
      if (!active) return
      setOrder(row)
      setLoadError(null)
      setState(row ? 'found' : 'missing')
    }).catch((cause: unknown) => {
      if (!active) return
      setLoadError(toUserErrorMessage(cause, 'This order could not be verified right now.'))
      setState('unverified')
    })
    return () => { active = false }
  }, [orderNumber, user?.id, authLoading])

  useEffect(() => {
    if (!orderNumber || !user) return
    let timer: number | null = null
    const onRealtime = (event: Event) => {
      const detail = (event as CustomEvent<{ name?: string }>).detail
      if (!detail?.name?.startsWith('order.') && detail?.name !== 'order.refund.updated') return
      if (timer !== null) window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        void getMyOrderByNumber(orderNumber).then((row) => {
          setOrder(row)
          setLoadError(null)
          setState(row ? 'found' : 'missing')
        }).catch((cause: unknown) => {
          setLoadError(toUserErrorMessage(cause, 'This order could not be verified right now.'))
          setState('unverified')
        })
      }, 150)
    }
    window.addEventListener('jtbazar-realtime', onRealtime)
    return () => {
      window.removeEventListener('jtbazar-realtime', onRealtime)
      if (timer !== null) window.clearTimeout(timer)
    }
  }, [orderNumber, user?.id])

  if (state === 'loading') return <main className="page-shell confirmation-page"><LoadingState label={t('Loading your order…')} /></main>

  if (state !== 'found' || !order) {
    const missing = state === 'missing'
    return <main className="page-shell confirmation-page">
      <section className="confirmation-card confirmation-card--premium">
        <div className="confirmation-card__topline"><span>JTBazar</span><span><ShieldCheck size={14} /> {t('Safe & secure checkout')}</span></div>
        <div className="confirmation-success-mark"><AlertCircle size={34} strokeWidth={1.8} /></div>
        <span className="confirmation-eyebrow">{t(missing ? 'ORDER NOT FOUND' : 'ORDER NOT VERIFIED')}</span>
        <h1>{t(missing ? 'We could not find this order.' : 'We could not verify this order.')}</h1>
        <p className="confirmation-lead">{t(loadError ?? (missing ? 'Check the order number or open the confirmation link from your account order history.' : 'Sign in to the account used for this order, then open it from your order history.'))}</p>
        {orderNumber && <div className="confirmation-order-ref"><span>{t('ORDER NUMBER CHECKED')}</span><strong>{orderNumber}</strong></div>}
        <div className="confirmation-actions">
          <Link to="/account" className="button button--outline">{t('Track My Order')}</Link>
          <Link to="/shop" className="button button--dark">{t('Continue Shopping')} <ArrowRight size={16} /></Link>
        </div>
        <p className="confirmation-help">{t('Need help?')} <Link to="/contact">{t('Contact our support team')}</Link></p>
      </section>
    </main>
  }

  const cancelled = order.order_status === 'cancelled'
  const statusLabel = order.order_status.replace(/_/g, ' ')
  const paymentLabel = order.payment_method === 'cod' ? 'Cash on Delivery (COD)' : order.payment_method.replace(/_/g, ' ')
  const breakdown = order.pricing_breakdown

  return <main className="page-shell confirmation-page">
    <section className="confirmation-card confirmation-card--premium">
      <div className="confirmation-card__topline"><span>JTBazar</span><span><ShieldCheck size={14} /> {t('Safe & secure checkout')}</span></div>
      <div className="confirmation-success-mark">{cancelled ? <XCircle size={34} strokeWidth={1.8} /> : <PackageCheck size={34} strokeWidth={1.8} />}</div>
      <span className="confirmation-eyebrow">{t('ORDER DETAILS')}</span>
      <h1>{t(cancelled ? 'This order was cancelled.' : 'Your order is on record.')}</h1>
      <p className="confirmation-lead">{t(cancelled ? 'Contact support if you need help with this order.' : 'Check the latest status below. Our team will contact you to confirm the delivery details.')}</p>
      <div className="confirmation-order-ref">
        <span>{t('YOUR ORDER NUMBER')}</span>
        <strong>{order.order_number}</strong>
        <small><PackageCheck size={14} /> {t('Keep this number for your records')}</small>
      </div>
      <div className="confirmation-status"><span className="confirmation-status__dot" /><div><strong>{t('Order status')}</strong><span>{t('Current status from your order record.')}</span></div><b>{t(statusLabel).toUpperCase()}</b></div>
      {!cancelled && <div className="confirmation-next">
        <h2>{t('What happens next?')}</h2>
        <div className="confirmation-steps">
          <div><span><PhoneCall size={18} /></span><section><strong>{t('We confirm your order')}</strong><p>{t('Our team will call you to verify your phone number and delivery address.')}</p></section></div>
        </div>
      </div>}
      <div className="confirmation-payment"><span><Clock3 size={17} /> {t('Payment method')}</span><strong>{t(paymentLabel)}</strong></div>
      {breakdown ? <>
        <div className="confirmation-payment"><span><PackageCheck size={17} /> {t('Item subtotal')}</span><strong>{formatPKR(Number(breakdown.item_subtotal))}</strong></div>
        {Number(breakdown.discount_amount) > 0 && <div className="confirmation-payment"><span>{t('Discount')}</span><strong>-{formatPKR(Number(breakdown.discount_amount))}</strong></div>}
        <div className="confirmation-payment"><span>{t('Delivery fee')}</span><strong>{formatPKR(Number(breakdown.delivery_fee))}</strong></div>
        <div className="confirmation-payment"><span><PackageCheck size={17} /> {t('Amount due on delivery')}</span><strong>{formatPKR(Number(breakdown.total))}</strong></div>
      </> : <div className="confirmation-payment"><span><PackageCheck size={17} /> {t('Order total')}</span><strong>{formatPKR(Number(order.total))}</strong></div>}
      <div className="confirmation-actions">
        <Link to="/account" className="button button--outline">{t('Track My Order')}</Link>
        <Link to="/shop" className="button button--dark">{t('Continue Shopping')} <ArrowRight size={16} /></Link>
      </div>
      <p className="confirmation-help">{t('Need help?')} <Link to="/contact">{t('Contact our support team')}</Link></p>
    </section>
  </main>
}
