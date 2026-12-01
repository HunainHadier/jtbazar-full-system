ALTER TABLE `SupportTicket`
  DROP FOREIGN KEY `SupportTicket_requesterId_fkey`;

ALTER TABLE `SupportTicket`
  MODIFY `requesterId` CHAR(36) NULL;

ALTER TABLE `SupportTicket`
  ADD CONSTRAINT `SupportTicket_requesterId_fkey`
  FOREIGN KEY (`requesterId`) REFERENCES `User`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;
