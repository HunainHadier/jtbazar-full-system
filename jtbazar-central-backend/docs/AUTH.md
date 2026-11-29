# Phase 3 — Authentication and Authorization

Implemented in `src/modules/auth`, `src/middleware/auth.ts` and `src/routes/auth.routes.ts`.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/v1/auth/register` | Customer registration with bcrypt password hash |
| POST | `/api/v1/auth/login/password` | Verify password, dispatch email OTP, return opaque challenge token |
| POST | `/api/v1/auth/otp/verify` | Verify hashed OTP; issue session or step up to TOTP |
| POST | `/api/v1/auth/mfa/verify` | Verify TOTP and issue an MFA-verified session |
| POST | `/api/v1/auth/google` | Verify Google ID token when `GOOGLE_CLIENT_ID` is configured |
| POST | `/api/v1/auth/refresh` | Rotate hashed refresh token; revoke family on reuse |
| POST | `/api/v1/auth/logout` | Revoke the whole refresh-token family |
| POST | `/api/v1/auth/mfa/setup` | Return an `otpauth://` URI once (requires AAL2) |
| POST | `/api/v1/auth/mfa/enable` | Confirm first TOTP code, enable MFA, revoke old sessions |
| GET | `/api/v1/auth/me` | Current account, roles and MFA status |

## Security properties

- No plaintext OTP is ever returned or stored. `AuthChallenge.codeHash` is an HMAC; the outbox payload carries an AES-256-GCM encrypted code for the future mail worker.
- Refresh tokens are stored only as SHA-256 hashes. Rotation issues a new token in the same family; reuse revokes the entire family.
- Access tokens are short-lived JWTs carrying `userId`, `sessionId`, `roles`, `aal` and `mfaVerified`.
- `requireAuth`, `requireRole`, `requireAal2` and `requireMfaVerified` provide explicit server-side authorization. No service-role credential exists in the request path.
- The TOTP secret is encrypted at rest and shown only once during setup. Enabling MFA revokes existing refresh sessions.
- Google sign-in is disabled unless `GOOGLE_CLIENT_ID` is configured. Password accounts must link Google deliberately; a different Google subject for the same email is rejected.
- Protected account IDs come from `PROTECTED_USER_IDS`; the owner account cannot be suspended or deleted.
- Exact guarded message preserved: `JTBazar authenticator verification is required.`

## Remaining in Phase 3

Core customer, vendor and admin REST APIs (catalog, cart, orders, vendor pickup, admin moderation/finance) will use these guards and the 48-table schema. Email delivery remains an outbox-only worker boundary; no external mail or Supabase service is contacted.
