ALTER TABLE `tickets` ADD COLUMN IF NOT EXISTS `recordType` varchar(24) DEFAULT 'reklamacja' NOT NULL;
