# JTBazar transactional email templates

All central-backend transactional emails use one branded layout rendered by
`src/modules/notifications/templates.ts`. The SMTP transporter and
`NotificationOutbox` architecture are unchanged:

```
business flow → NotificationOutbox (EMAIL row, encrypted payload)
              → outbox worker → renderEmail(payload, subject)
              → mailer.sendEmail({ to, subject, html, text })
              → local backend SMTP
```

The worker is still a separate process (`npm run outbox:worker`); the HTTP API
never sends email synchronously. Supabase Edge Functions are untouched.

## Master branding

| Element | Value |
| --- | --- |
| Page background | `#f4f6f3`, padding `35px 15px` |
| Font / text | `Arial, sans-serif`, `#26352d` |
| Card | `max-width:560px`, `#ffffff`, `border-radius:14px`, `1px solid #e7ece7` |
| Header | `#173f32`, `JTBazar`, tagline `Your marketplace, your choice` |
| Body heading | `#173f32` |
| Body copy | `#647168`, line-height `1.7` |
| OTP box | `#f0f5f1`, dashed `#173f32`, code `#173f32` 32px / letter-spacing 9px |
| Footer | `#f7f9f7`, `© JTBazar. All rights reserved.` |

Styles are inline (with a small `@media` fallback for narrow screens) so major
email clients keep the design. Every email also contains a plain-text
alternative. All dynamic HTML values pass through `escapeHtml()` before output.

## Template catalog

`purpose` and `encryptedCode` come from the AES-GCM encrypted outbox payload;
non-OTP templates are selected with `event`. Extra payload keys are optional
and are omitted from the email when absent.

| Template (`template` value) | Selection | Subject | Dynamic variables |
| --- | --- | --- | --- |
| `otp:login_otp` | `purpose=LOGIN_OTP` | Your JTBazar verification code | `encryptedCode`, `expiresInSeconds` |
| `otp:password_reset` | `purpose=PASSWORD_RESET` | Reset your JTBazar password | `encryptedCode`, `expiresInSeconds` |
| `otp:email_verify` | `purpose=EMAIL_VERIFY` | Verify your JTBazar email | `encryptedCode`, `expiresInSeconds` |
| `otp:mfa` | `purpose=MFA` | Your JTBazar authenticator code | `encryptedCode`, `expiresInSeconds` |
| `otp:google_bridge`, `otp:password_verify` | matching `purpose` | Confirm your JTBazar sign-in | `encryptedCode`, `expiresInSeconds` |
| `otp:generic` | any other encrypted code | Your JTBazar verification code | `encryptedCode`, `expiresInSeconds` |
| `event:order_placed` | `event=order_placed` | Order `<order_number>` placed (stored subject) | `order_id`, `order_number`, `total`, `item_count`, `platform` |
| `event:order_status` / `event:order_status_updated` | matching `event` | stored subject | `order_number`, `order_id`, `status` |
| `event:order_cancelled` / `event:cancellation` | matching `event` | stored subject | `order_number`, `order_id`, `reason` |
| `event:refund` / `event:refund_updated` | matching `event` | stored subject | `order_number`, `order_id`, `status`, `amount` |
| `event:welcome` / `event:registration` | matching `event` | stored subject | `name` |
| `event:password_changed` | matching `event` | stored subject | none |
| `event:account_security` / `event:security_notification` | matching `event` | stored subject | `title`, `message` |
| `event:vendor_notification` | matching `event` | stored subject | `title`, `message` |
| `event:admin_notification` | matching `event` | stored subject | `title`, `message` |
| `event:support_ticket_created` | matching `event` | stored subject | `ticket_id`, `ticket_subject`, `ticket_kind` |
| `event:support_reply` | `event=support_reply` or legacy `message`-only payload | stored subject | `message`, `ticket_id`, `ticket_subject` |
| `event:delivery_otp` | matching `event` | stored subject | `order_id`, `order_number`, `platform` |
| `event:generic` | unknown event | stored subject or `Your JTBazar account update` | `message` |

### OTP handling

The worker decrypts `payload.encryptedCode` with `OTP_PEPPER` at delivery time
and passes the six-digit value into the renderer. Cleartext codes are never
stored in the outbox, printed in logs, or accepted from another payload field.
A payload that claims to be an order but includes a `code` field is ignored by
the renderer. Expiry, attempt limits, `OTP_MAX_ATTEMPTS`, retry backoff and
`DEAD_LETTER` behaviour are unchanged.

### Active flows covered

- Registration / email verification OTP
- Login OTP (password → six-digit email code)
- Explicit OTP send (`login`, `signup`, `recovery`)
- Password recovery OTP (only for accounts with a password credential;
  Google-only accounts receive no OTP)
- Order confirmation and delivery-verification-request email rows
- Customer/vendor support ticket receipts and admin support replies
- Non-OTP rows that previously failed delivery now render purpose-specific
  branded content instead of throwing a missing-code error

Templates for welcome, password change, order status, cancellation, refund,
security and vendor/admin notifications are ready and tested. The backend does
not yet enqueue those events for every business flow; no new email triggers
were introduced in this task.

## SMTP configuration

Configuration is read from the local backend `.env` only:

```dotenv
EMAIL_DELIVERY_ENABLED=true
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=...
SMTP_PASSWORD=...
SMTP_FROM="JTBazar <jtbazar2423@gmail.com>"
```

`isEmailDeliveryConfigured()` requires `EMAIL_DELIVERY_ENABLED=true`, a
non-empty `SMTP_HOST`, `SMTP_USER` and `SMTP_PASSWORD`. When credentials are
missing, the worker returns without claiming rows and reports that delivery is
disabled — it never marks rows as delivered. Credentials are never exposed in
API responses, frontends, Swagger or logs. See `docs/SMTP_SETUP.md` for setup.

**Local status:** credentials are present in the backend `.env` so delivery is
*configuration-ready*. A real send was not performed in this local scope, so
actual SMTP delivery is **unverified**; verify it by starting the worker and
receiving a test email in your own inbox.

## Tests

```bash
npm test                 # includes email.templates.test.ts, outbox.worker.test.ts,
                         # mfa-bearer-token.regression.test.ts
npm run typecheck
npm run build
```

Template tests assert consistent branding, OTP content from encrypted payloads,
per-purpose copy, dynamic values, HTML escaping, plain-text output and the
worker's HTML + text delivery path.
