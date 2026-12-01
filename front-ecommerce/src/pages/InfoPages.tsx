import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, BadgeCheck, Clock3, ExternalLink, FileText, Leaf, Mail, MapPin, MessageCircle, NotebookPen, PackageCheck, Phone, Send, ShieldCheck, ShoppingBag, Store, Truck, Wallet, XCircle, UserCheck, UserRoundCog } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useCart } from '../contexts/CartContext'
import { useWishlist } from '../contexts/WishlistContext'
import { usePageMeta } from '../hooks/usePageMeta'
import { useStoreSettings } from '../hooks/useStoreSettings'
import { supportDestination } from '../utils/support'
import { useI18n } from '../i18n/LocaleContext'
import { useAuth } from '../contexts/AuthContext'
import { createCustomerSupportTicket, createGuestSupportTicket, getGuestSupportTicket, listMyCustomerSupportTickets, notifySupportEmail, type CustomerSupportTicket } from '../services/account/supportService'

function InfoLayout({ eyebrow, title, intro, children }: { eyebrow: string; title: React.ReactNode; intro: string; children: React.ReactNode }) {
  return <div className="page-shell info-page"><header className="info-page__heading"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{intro}</p></header>{children}</div>
}

export function AboutPage() {
  const { t } = useI18n()
  const settings = useStoreSettings()
  usePageMeta(t('About JTBazar'), t('A multi-vendor marketplace for thoughtful goods across everyday routines.'))
  return <InfoLayout eyebrow={t('A little about us')} title={<>{t('Space for the')} <em>{t('everyday idea.')}</em></>} intro={t(`${settings.storeName} is a multi-vendor marketplace connecting independent sellers with buyers across Pakistan.`)}>
    <section className="about-story">
      <div className="about-story__copy"><span className="eyebrow">{t('Our point of view')}</span><h2>{t('A marketplace made of many small stories.')}</h2><p>{t('JTBazar brings independent shops and their carefully chosen goods together in one place. Browse the catalog, learn about the shop behind an item, and keep your order details together in your account.')}</p><Link to="/shop" className="button button--dark">{t('Explore the marketplace')} <ArrowRight size={16} /></Link></div>
      <div className="about-story__visual" aria-hidden="true"><span className="about-story__orbit about-story__orbit--one" /><span className="about-story__orbit about-story__orbit--two" /><span className="about-story__visual-mark"><ShoppingBag size={38} /></span><span className="about-story__visual-label">JTBazar · Pakistan</span></div>
    </section>
    <div className="info-feature-grid about-values">
      <article><span><Leaf size={19} /></span><h2>{t('Thoughtful by design')}</h2><p>{t('A considered range of goods for creative routines, useful spaces and everyday moments.')}</p></article>
      <article><span><Store size={19} /></span><h2>{t('Independent shops')}</h2><p>{t('Each shop has its own identity, products and story. Find the seller details on shop and product pages.')}</p></article>
      <article><span><ShieldCheck size={19} /></span><h2>{t('Reviewed before listing')}</h2><p>{t('Seller applications are reviewed and products pass marketplace moderation before publication.')}</p></article>
    </div>
    <section className="about-journey"><div><span className="eyebrow">{t('How it works')}</span><h2>{t('From discovery to delivery')}</h2></div><div className="about-journey__steps"><article><span>01</span><strong>{t('Discover')}</strong><p>{t('Explore products and independent stores.')}</p></article><article><span>02</span><strong>{t('Place your order')}</strong><p>{t('Sign in to check out and keep order details in your account.')}</p></article><article><span>03</span><strong>{t('Follow progress')}</strong><p>{t('See marketplace and seller updates from your account.')}</p></article></div></section>
  </InfoLayout>
}

export function ContactPage() {
  const { t } = useI18n()
  const settings = useStoreSettings()
  const { user } = useAuth()
  const [formMessage, setFormMessage] = useState('')
  const [tickets, setTickets] = useState<CustomerSupportTicket[]>([])
  const [sending, setSending] = useState(false)
  const [guestReference, setGuestReference] = useState('')
  const [guestEmail, setGuestEmail] = useState('')
  const [guestStatus, setGuestStatus] = useState('')
  useEffect(() => { if (!user) { setTickets([]); return }; void listMyCustomerSupportTickets().then(setTickets).catch(() => {}) }, [user?.id])
  usePageMeta(t('Contact'), t('Contact JTBazar support.'))
  const destination = supportDestination(undefined, settings.supportWhatsapp)
  const email = settings.supportEmail
  const phone = settings.supportPhone
  async function submitContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const subject = String(data.get('subject') ?? '').trim()
    if (user) {
      setSending(true)
      try {
        const ticket = await createCustomerSupportTicket(subject, String(data.get('message') ?? '').trim())
        const emailed = await notifySupportEmail(ticket.id, 'customer', 'created')
        setTickets((current) => [ticket, ...current])
        form.reset()
        setFormMessage(emailed ? 'Support request sent. We will reply here and by email.' : 'Support request saved. Email notifications are not configured yet.')
      } catch (cause) { setFormMessage(cause instanceof Error ? cause.message : 'Support request could not be sent.') }
      finally { setSending(false) }
      return
    }
    setSending(true)
    try {
      const ticket = await createGuestSupportTicket({ requesterName: String(data.get('name') ?? ''), requesterEmail: String(data.get('email') ?? ''), subject, message: String(data.get('message') ?? '') })
      setGuestReference(ticket.id); setGuestEmail(String(data.get('email') ?? ''))
      form.reset()
      setFormMessage(`Support request saved. Reference: ${ticket.id}. Status: ${ticket.status}.`)
    } catch (cause) { setFormMessage(cause instanceof Error ? cause.message : 'Support request could not be saved.') }
    finally { setSending(false) }
  }
  async function checkGuestTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setGuestStatus('')
    try { const ticket = await getGuestSupportTicket(guestReference, guestEmail); setGuestStatus(`Status: ${ticket.status.replace('_', ' ')}${ticket.adminResponse ? ` · Reply: ${ticket.adminResponse}` : ''}`) }
    catch (cause) { setGuestStatus(cause instanceof Error ? cause.message : 'Request status could not be loaded.') }
  }
  return <InfoLayout eyebrow={t('Questions & notes')} title={<>{t('Let’s keep the')} <em>{t('conversation clear.')}</em></>} intro={t('Reach the marketplace support team for help with orders, delivery, returns or seller questions.')}>
    <div className="contact-layout">
    <section className="contact-form-panel">
      <div className="contact-form-heading"><span className="eyebrow">{t('Send a message')}</span><h2>{t('How can we help?')}</h2><p>{t('Share a few details and we will help you find the right next step.')}</p></div>
      <form className="contact-form" onSubmit={submitContact}>
        <div className="form-grid">
          {!user && <><div className="form-field"><label htmlFor="contact-name">{t('Your name')} <span>*</span></label><input id="contact-name" name="name" autoComplete="name" required maxLength={120} /></div>
          <div className="form-field"><label htmlFor="contact-email">{t('Email address')} <span>*</span></label><input id="contact-email" name="email" type="email" autoComplete="email" required maxLength={254} /></div></>}
          <div className="form-field form-field--wide"><label htmlFor="contact-subject">{t('What do you need help with?')} <span>*</span></label><select id="contact-subject" name="subject" required defaultValue=""><option value="" disabled>{t('Choose a topic')}</option><option>{t('Order or delivery')}</option><option>{t('Return or refund')}</option><option>{t('Seller question')}</option><option>{t('Other')}</option></select></div>
          <div className="form-field form-field--wide"><label htmlFor="contact-message">{t('Message')} <span>*</span></label><textarea id="contact-message" name="message" rows={6} required minLength={10} maxLength={4000} placeholder={t('Include your order number if your message is about an order.')} /></div>
        </div>
        <div className="contact-form-submit"><button className="button button--dark" type="submit" disabled={sending}>{sending ? 'Sending…' : user ? 'Send support request' : t('Continue to support')} <Send size={15} /></button>{formMessage && <p role="status">{formMessage}</p>}</div>
      </form>
    </section>
    <aside className="contact-aside"><div className="contact-aside__intro"><span className="contact-aside__icon"><MessageCircle size={21} /></span><span className="eyebrow">{t('Customer support')}</span><h2>{t('A real person, one clear message away.')}</h2><p>{t('Choose the contact route that works for your question. For an order, add its order number so we can find it faster.')}</p></div>
      <div className="contact-methods">
        {email && <a className="contact-method" href={`mailto:${email}`}><span><Mail size={17} /></span><span><small>{t('Email support')}</small><strong>{email}</strong></span><ArrowRight size={15} /></a>}
        {phone && <a className="contact-method" href={`tel:${phone.replace(/\s/g, '')}`}><span><Phone size={17} /></span><span><small>{t('Call support')}</small><strong>{phone}</strong></span><ArrowRight size={15} /></a>}
        {destination.startsWith('https://') && <a className="contact-method" href={destination} target="_blank" rel="noopener noreferrer"><span><MessageCircle size={17} /></span><span><small>{t('WhatsApp')}</small><strong>{t('Message our support team')}</strong></span><ExternalLink size={14} /></a>}
        <Link className="contact-method" to="/faq"><span><PackageCheck size={17} /></span><span><small>{t('Looking for an answer?')}</small><strong>{t('Browse common questions')}</strong></span><ArrowRight size={15} /></Link>
      </div>
      <div className="contact-aside__note"><ShieldCheck size={16} /><p>{user ? t('Your message is saved as a private support request. You can return here to follow its status.') : t('Signed-in customers can send a private support request and follow its status from this page.')}</p></div>
    </aside>
    </div>
    {!user && <section className="contact-form-panel"><div className="contact-form-heading"><span className="eyebrow">Request tracking</span><h2>Check an existing request</h2><p>Use the reference shown after submission and the same email address.</p></div><form className="contact-form" onSubmit={checkGuestTicket}><div className="form-grid"><div className="form-field"><label htmlFor="support-reference">Request reference</label><input id="support-reference" value={guestReference} onChange={event=>setGuestReference(event.target.value)} required /></div><div className="form-field"><label htmlFor="support-reference-email">Email address</label><input id="support-reference-email" type="email" value={guestEmail} onChange={event=>setGuestEmail(event.target.value)} required /></div></div><div className="contact-form-submit"><button className="button button--outline">Check status</button>{guestStatus && <p role="status">{guestStatus}</p>}</div></form></section>}
    {user && tickets.length > 0 && <section className="contact-history"><div className="contact-history__heading"><span className="eyebrow">{t('Your requests')}</span><h2>{t('Support history')}</h2></div>{tickets.map((ticket) => <article key={ticket.id} className="contact-history__item"><div><strong>{ticket.subject}</strong><span className={`support-ticket-status support-ticket-status--${ticket.status}`}>{ticket.status.replace('_', ' ')}</span></div><p>{ticket.message}</p><small>{new Date(ticket.created_at).toLocaleDateString()}</small>{ticket.admin_response && <blockquote><strong>{t('Marketplace reply')}</strong><br />{ticket.admin_response}</blockquote>}</article>)}</section>}
  </InfoLayout>
}

export function FAQPage() {
  const { t } = useI18n()
  const settings = useStoreSettings()
  usePageMeta(t('Frequently asked questions'), t('Answers about orders, payments, delivery, returns and customer accounts.'))
  const faqItems = [
    { question: 'How is my order confirmed?', answer: 'After you place an order, the JTBazar team calls the phone number you provided to confirm the order and its details. Order processing begins after confirmation.' },
    { question: 'Which payment methods can I use?', answer: 'Cash on Delivery is currently the only payment option on JTBazar. Pay in cash when your order arrives; the website and app do not currently offer an online payment gateway or other payment methods.' },
    { question: 'How are delivery charges calculated?', answer: 'Delivery charges are dynamic and are calculated according to the order and delivery details. The applicable delivery charge is shown at checkout before you place the order.' },
    { question: 'Who delivers my order?', answer: 'Your order is delivered by a JTBazar delivery rider. Sellers do not receive your personal phone number or delivery address for delivery.' },
    { question: 'What happens if a product is unavailable?', answer: 'If a product is unavailable, JTBazar will contact you to discuss the available next steps.' },
    { question: 'Can I cancel my order?', answer: 'You can cancel an order yourself while its status is Pending. Once the order moves beyond Pending, the cancellation option is no longer available; contact customer support for help.' },
    { question: 'What is the return or refund policy?', answer: 'Submit an eligible return or complaint request through your account within the applicable policy period. Each request is reviewed by JTBazar; it is not automatically approved. Food and perishable items are reviewed separately.' },
    { question: 'How will I receive order and account updates?', answer: 'JTBazar may send order updates and important account notifications by email and in-app notifications. Browser or device push notifications are sent only after you grant notification permission.' },
    { question: 'How do I contact support?', answer: settings.supportEmail ? `Email ${settings.supportEmail} or use the contact page. Include your order number so we can help faster.` : 'Use the contact page or submit a support ticket from your account. Include your order number so we can help faster.' },
    { question: 'Can I suspend or delete my account?', answer: 'To request account suspension, submit a support ticket. You can request account deletion through the account deletion option available in JTBazar.' },
  ]
  return <InfoLayout eyebrow={t('Helpful notes')} title={<>{t('Frequently')} <em>{t('asked.')}</em></>} intro={t('Straight answers about ordering, payment, delivery and marketplace policies.')}><div className="info-accordion">{faqItems.map((item) => <details className="faq-item" key={item.question}><summary>{t(item.question)}<span aria-hidden="true">+</span></summary><p>{t(item.answer)}</p></details>)}</div></InfoLayout>
}

export function PrivacyPage() {
  const { t } = useI18n()
  const cart = useCart()
  const wishlist = useWishlist()
  const { user } = useAuth()
  usePageMeta(t('Privacy'), t('How JTBazar collects, uses and protects customer information.'))
  return <InfoLayout eyebrow={t('Privacy')} title={<>{t('Your details,')} <em>{t('handled with care.')}</em></>} intro={t('This policy explains how JTBazar uses customer information to operate the marketplace, confirm orders, arrange delivery and provide support. Last updated: 26 November 2026.')}>
    <div className="policy-grid privacy-grid">
      <article className="policy-card"><span className="policy-card__icon"><ShieldCheck size={18} /></span><span className="eyebrow">{t('01 · Information we collect')}</span><h2>{t('Account and order details')}</h2><p>{t('Depending on how you use JTBazar, we may collect your name, email address, phone number, account details, saved addresses, delivery instructions, order information, payment method and support messages.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><ShoppingBag size={18} /></span><span className="eyebrow">{t('02 · How we use information')}</span><h2>{t('Orders, delivery and support')}</h2><p>{t('We use relevant information to manage your account, contact you to confirm orders, check product availability, arrange delivery, share order and account updates, respond to support requests and investigate complaints.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><Truck size={18} /></span><span className="eyebrow">{t('03 · Delivery access')}</span><h2>{t('Only your assigned JTBazar rider')}</h2><p>{t('Your delivery name, phone number and location are shared only with the JTBazar delivery rider assigned to your order, so the rider can complete that delivery. The rider is part of JTBazar’s delivery team. Sellers are not given your personal phone number or delivery location.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><Store size={18} /></span><span className="eyebrow">{t('04 · Authorized access')}</span><h2>{t('Restricted admin access')}</h2><p>{t('Customer information can be viewed only by authenticated and authorized JTBazar administrators or team members who have been granted the required access to perform their duties. We do not make customer information available to unauthorized staff.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><ShieldCheck size={18} /></span><span className="eyebrow">{t('05 · Account security')}</span><h2>{t('Passwords and protection')}</h2><p>{t('Customer passwords are handled through a secure authentication system. Account access is protected by authentication, and security measures are used to help prevent unauthorized access and misuse.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><FileText size={18} /></span><span className="eyebrow">{t('06 · Cookies and storage')}</span><h2>{t('Essential website and app functions')}</h2><p>{t('JTBazar may use essential cookies and device or browser storage to keep you signed in, remember your cart and preferences, and support the security and operation of the website or app.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><Mail size={18} /></span><span className="eyebrow">{t('07 · Notifications')}</span><h2>{t('Email, in-app and push updates')}</h2><p>{t('We may send order updates and important account notifications by email and through the website or app. Browser or device push notifications are sent only if you grant permission on your device or browser.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><UserRoundCog size={18} /></span><span className="eyebrow">{t('08 · Your account choices')}</span><h2>{t('Update, suspend or delete your account')}</h2><p>{t('You can update available account details in your profile. To request account suspension, submit a support ticket. If you want to delete your account, use the account deletion option available in JTBazar and follow the on-screen steps.')}</p><Link className="text-link" to="/contact">{t('Contact support')} <ArrowRight size={15} /></Link></article>
    </div>
    <section className="privacy-local-controls"><div><span className="eyebrow">{t('On this device')}</span><h2>{t('Clear your saved cart')}</h2><p>{user ? t('This removes the items in your account cart from the database. Your account wishlist stays saved.') : t('This clears the temporary guest cart and saved items in this browser session only.')}</p></div><button type="button" className="button button--outline" onClick={() => { cart.clear(); if (!user) wishlist.ids.forEach((id) => { void wishlist.toggle(id) }) }}>{user ? t('Clear saved cart') : t('Clear guest cart and saved items')}</button></section>
    <div className="policy-page-cta"><div><strong>{t('Questions about your information?')}</strong><p>{t('Contact JTBazar support if you have a question about your personal information.')}</p></div><Link className="button button--dark" to="/contact">{t('Contact support')} <ArrowRight size={15} /></Link></div>
  </InfoLayout>
}

export function ShippingPage() {
  const { t } = useI18n()
  usePageMeta(t('Shipping and delivery'), t('How JTBazar confirms and delivers your orders.'))
  return <InfoLayout eyebrow={t('Shipping & delivery')} title={<>{t('From order confirmation')} <em>{t('to your door.')}</em></>} intro={t('JTBazar confirms orders and manages delivery through its own delivery team. Last updated: 26 November 2026.')}>
    <div className="policy-summary"><span className="policy-summary__icon"><Truck size={21} /></span><div><span className="eyebrow">{t('Delivery at a glance')}</span><h2>{t('Dynamic delivery charges')}</h2><p>{t('Delivery charges are calculated according to the order and delivery details. The exact applicable charge is shown at checkout before you place your order.')}</p></div><span className="policy-summary__badge">{t('Delivered by JTBazar')}</span></div>
    <div className="policy-grid">
      <article className="policy-card"><span className="policy-card__icon"><Phone size={18} /></span><span className="eyebrow">01 · {t('Order confirmation')}</span><h2>{t('We call to confirm your order')}</h2><p>{t('After you place an order, the JTBazar team calls the phone number you provided to confirm the order and its details. Order processing begins after confirmation. Please keep your phone number active and respond to the confirmation call.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><PackageCheck size={18} /></span><span className="eyebrow">02 · {t('Delivery')}</span><h2>{t('Delivered by a JTBazar rider')}</h2><p>{t('Your order is delivered by a JTBazar delivery rider. The rider assigned to your order receives the delivery information needed to complete that order. Sellers do not handle your delivery or receive your personal delivery contact details.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><Clock3 size={18} /></span><span className="eyebrow">03 · {t('Delivery timing')}</span><h2>{t('Delivery arrangements')}</h2><p>{t('Delivery timing depends on your delivery location, order and product availability. JTBazar will communicate relevant delivery updates. Unexpected circumstances may cause delays.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><MapPin size={18} /></span><span className="eyebrow">04 · {t('Your address')}</span><h2>{t('Provide complete details')}</h2><p>{t('Provide a complete address, including house or building number, street, area, city and a nearby landmark. You or an authorized recipient should be reachable and available at the delivery location.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><Wallet size={18} /></span><span className="eyebrow">05 · {t('Payment and charges')}</span><h2>{t('Cash on Delivery')}</h2><p>{t('Cash on Delivery is currently the only payment option on JTBazar. Pay in cash when your order arrives. Delivery charges are calculated dynamically and shown at checkout before you place the order.')}</p></article>
    </div>
    <div className="policy-page-cta"><div><strong>{t('Need help with a delivery?')}</strong><p>{t('Contact support promptly and include your order number.')}</p></div><Link className="button button--dark" to="/contact">{t('Contact support')} <ArrowRight size={15} /></Link></div>
  </InfoLayout>
}

export function ReturnsPage() {
  const { t } = useI18n()
  usePageMeta(t('Returns and complaints'), t('How to request a return, refund or complaint from your account.'))
  return <InfoLayout eyebrow={t('Returns & complaints')} title={<>{t('A clear review process,')} <em>{t('with JTBazar.')}</em></>} intro={t('Submit a request against an eligible delivered order item and follow its progress from your account. Last updated: 7 November 2026.')}>
    <div className="policy-summary policy-summary--returns"><span className="policy-summary__icon"><ArrowRight size={21} /></span><div><span className="eyebrow">{t('Damage return request window')}</span><h2>2 <small>{t('calendar days after delivery')}</small></h2><p>{t('Submit a damage-related request within 2 calendar days of delivery. Every request is reviewed by JTBazar and is not automatically approved.')}</p></div><Link className="button button--dark" to="/account">{t('Open your orders')} <ArrowRight size={15} /></Link></div>
    <div className="policy-grid policy-grid--three">
      <article className="policy-card"><span className="policy-card__icon"><BadgeCheck size={18} /></span><span className="eyebrow">01 · {t('Eligible issues')}</span><h2>{t('Wrong, damaged or defective')}</h2><p>{t('You may request a review if the wrong item or variant was delivered, an item arrived damaged or defective, an item is materially different from its listing, or an item is missing from your order. The team reviews the details and available evidence.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><Leaf size={18} /></span><span className="eyebrow">02 · {t('Food and groceries')}</span><h2>{t('Food and perishable items')}</h2><p>{t('Food, fresh produce and other perishable or hygiene-sensitive products are not covered by the standard 2-day return window. Contact JTBazar support about a food order issue so the team can review it.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><NotebookPen size={18} /></span><span className="eyebrow">03 · {t('How to request')}</span><h2>{t('Open a case in your account')}</h2><p>{t('Sign in, open your order, select the affected item and choose the relevant return, refund or complaint option. Explain what happened. A photo or other evidence is required for return and complaint cases; a refund request may be submitted without an evidence image.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><MessageCircle size={18} /></span><span className="eyebrow">04 · {t('Review')}</span><h2>{t('JTBazar reviews your request')}</h2><p>{t('JTBazar reviews the request, order details and any evidence you provide, then decides the appropriate next steps. You can follow the case status and decision from your account.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><PackageCheck size={18} /></span><span className="eyebrow">05 · {t('Returning an item')}</span><h2>{t('Wait for instructions')}</h2><p>{t('Keep the item, packaging and included accessories in their original condition where reasonably possible. Do not send or hand an item back until JTBazar provides return or collection instructions. The arrangement depends on the item and service availability.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><Wallet size={18} /></span><span className="eyebrow">06 · {t('Refunds')}</span><h2>{t('After approval and verification')}</h2><p>{t('Refunds are considered for approved cases, including verified wrong, damaged, defective or missing items and eligible cancellations where payment was collected. JTBazar currently offers cash on delivery. For an approved refund, support will verify the order and coordinate the refund method and timing with you individually.')}</p></article>
    </div>
    <div className="policy-page-cta"><div><strong>{t('Need help with a return or refund?')}</strong><p>{t('Include your order number and the affected item when contacting support.')}</p></div><Link className="button button--outline" to="/contact">{t('Contact support')} <ArrowRight size={15} /></Link></div>
  </InfoLayout>
}

export function TermsPage() {
  const { t } = useI18n()
  usePageMeta(t('Terms of Service'), t('The terms for using JTBazar, placing orders and shopping through our marketplace.'))
  return <InfoLayout eyebrow={t('Marketplace terms')} title={<>{t('Clear terms for')} <em>{t('confident shopping.')}</em></>} intro={t('Please read these terms before using JTBazar or placing an order. By using the marketplace, you agree to follow these terms. Last updated: 26 November 2026.')}>
    <div className="policy-summary">
      <span className="policy-summary__icon"><ShieldCheck size={21} /></span>
      <div><span className="eyebrow">{t('A marketplace built on clarity')}</span><h2>{t('JTBazar · Terms of Service')}</h2><p>{t('These terms apply to customers and sellers using the JTBazar marketplace.')}</p></div>
    </div>
    <div className="policy-grid">
      <article className="policy-card"><span className="policy-card__icon"><ShoppingBag size={18} /></span><span className="eyebrow">01 · {t('Using JTBazar')}</span><h2>{t('Marketplace access')}</h2><p>{t('JTBazar provides an online marketplace for customers to browse and order products. You must use the website or app lawfully, provide accurate information and avoid misuse, fraudulent activity, fake orders or attempts to access accounts or information without authorization.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><Phone size={18} /></span><span className="eyebrow">02 · {t('Order confirmation')}</span><h2>{t('Phone confirmation before processing')}</h2><p>{t('After an order is placed, the JTBazar team calls the customer to confirm the order and its details. Order processing begins after confirmation. JTBazar may contact the customer if an item is unavailable or an issue needs to be clarified.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><BadgeCheck size={18} /></span><span className="eyebrow">03 · {t('Prices and availability')}</span><h2>{t('Current listings and stock')}</h2><p>{t('Prices are displayed in Pakistani Rupees (PKR) and may be updated. Product availability depends on current stock and may change. If an ordered product is unavailable, JTBazar will contact the customer to discuss the next steps.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><Wallet size={18} /></span><span className="eyebrow">04 · {t('Payment')}</span><h2>{t('Available payment methods')}</h2><p>{t('Cash on Delivery is currently the only payment option offered by JTBazar. Customers pay in cash when their order is delivered. No online payment gateway or other payment method is available on the website or app.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><Truck size={18} /></span><span className="eyebrow">05 · {t('Delivery charges and delivery')}</span><h2>{t('Dynamic charges and JTBazar delivery')}</h2><p>{t('Delivery charges are dynamic and calculated according to the order and delivery details. The applicable charge is shown at checkout before the order is placed. Orders are delivered by JTBazar delivery riders, not by the sellers.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><XCircle size={18} /></span><span className="eyebrow">06 · {t('Order cancellation')}</span><h2>{t('Cancellation while Pending')}</h2><p>{t('Customers may cancel an order themselves while its status is Pending. Once an order moves beyond Pending, the normal cancellation option is not available. For help after that stage, contact JTBazar customer support.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><UserCheck size={18} /></span><span className="eyebrow">07 · {t('Customer responsibilities')}</span><h2>{t('Accurate details and order receipt')}</h2><p>{t('Customers must provide a correct name, phone number and delivery address; review product details and prices before ordering; remain available to receive the delivery; pay using the selected payment method; and avoid fake orders or misleading information.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><Store size={18} /></span><span className="eyebrow">08 · {t('Seller responsibilities')}</span><h2>{t('Accurate listings and marketplace rules')}</h2><p>{t('Sellers must provide accurate product descriptions and images, maintain product quality and authenticity, keep stock information accurate, follow JTBazar marketplace rules and must not list fake, prohibited or misleading products.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><ShieldCheck size={18} /></span><span className="eyebrow">09 · {t('Account restrictions')}</span><h2>{t('Suspension and termination')}</h2><p>{t('JTBazar may restrict, suspend or terminate an account where there is suspected fraud, fake orders, prohibited or misleading listings, misuse of the platform, unauthorized activity or another serious violation of these terms.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><MessageCircle size={18} /></span><span className="eyebrow">10 · {t('Complaints and disputes')}</span><h2>{t('Support review and resolution')}</h2><p>{t('Customers may submit a support ticket about an order or marketplace issue. JTBazar reviews the complaint and may request relevant information from the customer or seller. After review, JTBazar communicates the resolution in line with its applicable policies.')}</p><Link className="text-link" to="/contact">{t('Contact support')} <ArrowRight size={15} /></Link></article>
      <article className="policy-card"><span className="policy-card__icon"><FileText size={18} /></span><span className="eyebrow">11 · {t('Intellectual property')}</span><h2>{t('JTBazar content and seller materials')}</h2><p>{t('JTBazar branding, logo, website design and original content may not be copied, reproduced or used commercially without permission. Sellers are responsible for ensuring they have the rights and permissions needed for product images and descriptions they upload.')}</p></article>
      <article className="policy-card"><span className="policy-card__icon"><Clock3 size={18} /></span><span className="eyebrow">12 · {t('Policy updates')}</span><h2>{t('Changes to these terms')}</h2><p>{t('JTBazar may update its Terms of Service and other marketplace policies when needed. Updated policies will be published on the website or app with a Last Updated date. Customers may be informed about important changes.')}</p></article>
    </div>
    <div className="policy-page-cta"><div><strong>{t('Need help before placing an order?')}</strong><p>{t('Our support team can help clarify marketplace and order questions.')}</p></div><Link className="button button--dark" to="/contact">{t('Contact support')} <ArrowRight size={15} /></Link></div>
  </InfoLayout>
}
