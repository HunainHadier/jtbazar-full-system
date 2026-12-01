import { useState, type FormEvent } from 'react'
import { Mail, MessageCircle, ShieldCheck, Send } from 'lucide-react'
import { Link } from 'react-router-dom'
import { usePageMeta } from '../hooks/usePageMeta'
import { useStoreSettings } from '../hooks/useStoreSettings'
import { supportDestination } from '../utils/support'
import { useI18n } from '../i18n/LocaleContext'
import { useAuth } from '../contexts/AuthContext'
import { createAccountDeletionRequest, createGuestAccountDeletionRequest } from '../services/account/supportService'

export function DeleteAccountPage() {
  const { t } = useI18n()
  const settings = useStoreSettings()
  const { user } = useAuth()
  const [status, setStatus] = useState('')
  usePageMeta(t('Request account deletion'), t('Request deletion of your JTBazar account and associated personal information.'))
  const email = settings.supportEmail?.trim()
  const whatsapp = supportDestination(undefined, settings.supportWhatsapp)
  const canEmail = Boolean(email)
  const canWhatsApp = whatsapp.startsWith('https://')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const name = String(data.get('name') ?? '').trim()
    const accountEmail = String(data.get('email') ?? '').trim()
    const reason = String(data.get('reason') ?? '').trim()
    const body = [
      t('I am requesting deletion of my JTBazar account and associated personal data.'),
      '',
      `${t('Name')}: ${name}`,
      `${t('JTBazar account email')}: ${accountEmail}`,
      `${t('Reason (optional)')}: ${reason || t('Not provided')}`,
      '',
      t('Please verify my identity using a secure process before taking action and confirm when the request is completed.'),
    ].join('\\n')
    try {
      const ticket = user
        ? await createAccountDeletionRequest(body, name)
        : await createGuestAccountDeletionRequest({ requesterName: name, requesterEmail: accountEmail, message: body })
      setStatus(`Request recorded for support review. Reference: ${ticket.id}. Status: ${ticket.status}. No account data has been deleted.`)
      form.reset()
    } catch (cause) {
      setStatus(cause instanceof Error ? cause.message : 'Your deletion request could not be recorded. Please retry.')
    }
  }
  return <div className="page-shell info-page">
    <header className="info-page__heading">
      <span className="eyebrow">{t('JTBazar · Privacy')}</span>
      <h1>{t('Request')} <em>{t('account deletion.')}</em></h1>
      <p>{t('Use this public page to ask JTBazar to delete your account. You do not need to sign in or reinstall the app to submit a request.')}</p>
    </header>
    <div className="contact-layout">
      <section className="contact-form-panel">
        <div className="contact-form-heading"><span className="eyebrow">{t('Deletion request')}</span><h2>{t('Tell us which account to delete')}</h2><p>{t('Enter the email address associated with your JTBazar account. Do not share your password or OTP.')}</p></div>
        <form className="contact-form" onSubmit={submit}>
          <div className="form-grid">
            <div className="form-field"><label htmlFor="delete-name">{t('Your name *')}</label><input id="delete-name" name="name" autoComplete="name" required maxLength={120} /></div>
            <div className="form-field"><label htmlFor="delete-email">{t('JTBazar account email *')}</label><input id="delete-email" name="email" type="email" autoComplete="email" required maxLength={254} /></div>
            <div className="form-field form-field--wide"><label htmlFor="delete-reason">{t('Reason (optional)')}</label><textarea id="delete-reason" name="reason" rows={3} maxLength={1000} /></div>
          </div>
          <div className="contact-form-submit">
            <button className="button button--dark" type="submit"><Send size={15} /> {t('Prepare deletion request')}</button>
            {status && <p role="status">{status}</p>}
          </div>
          {!canEmail && !canWhatsApp && <p>{t('Support contact details are not currently published.')} <Link to="/contact">{t('Contact JTBazar support')}</Link>.</p>}
        </form>
      </section>
      <aside className="contact-aside">
        <div className="contact-aside__intro"><span className="contact-aside__icon"><ShieldCheck size={21} /></span><span className="eyebrow">{t('What happens next')}</span><h2>{t('Your request and your data')}</h2><p>{t('JTBazar support will verify that you control the account before processing a deletion request. We will confirm the outcome using the contact details you provide.')}</p></div>
        <div className="contact-methods">
          {canEmail && <a className="contact-method" href={`mailto:${email}`}><span><Mail size={17} /></span><span><small>{t('Email support')}</small><strong>{email}</strong></span></a>}
          {canWhatsApp && <a className="contact-method" href={whatsapp} target="_blank" rel="noopener noreferrer"><span><MessageCircle size={17} /></span><span><small>{t('WhatsApp support')}</small><strong>{t('Message JTBazar')}</strong></span></a>}
        </div>
        <div className="contact-aside__note"><ShieldCheck size={16} /><p>{t('After verification, JTBazar will delete or de-identify personal account data that is not required to be retained. Limited order, transaction, fraud-prevention or legal records may be retained where required by law or for legitimate security purposes.')}</p></div>
        <p><Link to="/privacy">{t('Read the Privacy Policy')}</Link></p>
      </aside>
    </div>
  </div>
}
