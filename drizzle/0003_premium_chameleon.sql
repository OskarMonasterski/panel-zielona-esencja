CREATE TABLE `teamMembers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`name` varchar(96) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `teamMembers_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `sheetsConfigs` MODIFY COLUMN `sheetName` varchar(128) NOT NULL DEFAULT 'Automatycznie';--> statement-breakpoint
ALTER TABLE `tickets` MODIFY COLUMN `orderNumber` varchar(128);--> statement-breakpoint
ALTER TABLE `tickets` MODIFY COLUMN `caseType` varchar(128);--> statement-breakpoint
ALTER TABLE `tickets` MODIFY COLUMN `reason` varchar(255);--> statement-breakpoint
ALTER TABLE `tickets` MODIFY COLUMN `channel` varchar(64);--> statement-breakpoint
ALTER TABLE `tickets` MODIFY COLUMN `rw` varchar(8);--> statement-breakpoint
ALTER TABLE `tickets` MODIFY COLUMN `month` varchar(32);--> statement-breakpoint
ALTER TABLE `tickets` ADD `ticketDate` varchar(10);--> statement-breakpoint
ALTER TABLE `tickets` ADD `claimNumber` varchar(128);--> statement-breakpoint
ALTER TABLE `tickets` ADD `amount` decimal(12,2);--> statement-breakpoint
ALTER TABLE `tickets` ADD `currency` enum('PLN','EUR');--> statement-breakpoint
ALTER TABLE `tickets` ADD `status` varchar(32);--> statement-breakpoint
ALTER TABLE `tickets` ADD `author` varchar(96);--> statement-breakpoint
ALTER TABLE `tickets` ADD `sheetTab` varchar(128);