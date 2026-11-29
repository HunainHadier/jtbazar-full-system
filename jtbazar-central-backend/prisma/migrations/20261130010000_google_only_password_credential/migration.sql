-- Make passwordHash nullable so Google-only accounts have no password credential.
-- Existing rows are preserved; new Google-only accounts are created with NULL.
ALTER TABLE `User` MODIFY COLUMN `passwordHash` VARCHAR(255) NULL;
