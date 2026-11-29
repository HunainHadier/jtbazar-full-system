# Edge Functions snapshot

Source: production project `xrrhbnnzjqkqnqdvayjw`. Captured function source files only; not deployed to any project by this commit.

The source references environment variables; their values are deliberately not exported. Configure development-only values separately in Supabase secrets. Never copy production service-role keys, SMTP passwords, Firebase service-account JSON, JWT secrets, or other production secrets into Git.

Captured active functions:
- `marketplace-email-notifications`
- `verify-current-password`
- `admin-account-suspension`
- `firebase-push-notifications`
- `support-email`
- `vendor-cnic-retention-cleanup`
- `vendor-document-access`
- `auth-login-challenge`
- `commerce-email`

Required environment variable names observed in source:
- `ALLOWED_ORIGIN`
- `FIREBASE_SERVICE_ACCOUNT_JSON`
- `SMTP_APP_PASSWORD`
- `SMTP_FROM`
- `SMTP_FROM_EMAIL`
- `SMTP_HOST`
- `SMTP_HOSTNAME`
- `SMTP_LOGIN`
- `SMTP_PASS`
- `SMTP_PASSWORD`
- `SMTP_PORT`
- `SMTP_USER`
- `SMTP_USERNAME`
- `SUPABASE_ANON_KEY`
- `SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_PUBLISHABLE_KEYS`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_URL`
- `SUPPORT_INBOX_EMAIL`

Review each function and its permissions before deploying to development. Function versions in the hosted production project are recorded in `../edge-functions-manifest.json`.
