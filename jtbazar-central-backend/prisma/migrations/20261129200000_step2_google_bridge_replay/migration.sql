-- Step 2: one-time Google bridge handoff records.
-- Additive only: no columns or tables are removed or rewritten.

-- AlterEnum
ALTER TABLE `AuthChallenge` MODIFY `kind` ENUM('LOGIN_OTP', 'PASSWORD_VERIFY', 'MFA', 'EMAIL_VERIFY', 'PASSWORD_RESET', 'GOOGLE_BRIDGE') NOT NULL;
