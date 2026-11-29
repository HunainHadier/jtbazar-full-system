-- Step 1: bind assurance to stored refresh families and add password-reset challenges.
-- Additive only: new enum value, new defaulted columns, new table.

-- AlterEnum
ALTER TABLE `AuthChallenge` MODIFY `kind` ENUM('LOGIN_OTP', 'PASSWORD_VERIFY', 'MFA', 'EMAIL_VERIFY', 'PASSWORD_RESET') NOT NULL;

-- AlterTable
ALTER TABLE `RefreshToken` ADD COLUMN `aal` ENUM('aal1', 'aal2') NOT NULL DEFAULT 'aal1',
    ADD COLUMN `mfaVerified` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `MfaRecoveryCode` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `codeHash` CHAR(64) NOT NULL,
    `usedAt` DATETIME(6) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    UNIQUE INDEX `MfaRecoveryCode_codeHash_key`(`codeHash`),
    INDEX `MfaRecoveryCode_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `MfaRecoveryCode` ADD CONSTRAINT `MfaRecoveryCode_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
