CREATE TABLE `sheetsConfigs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`spreadsheetId` varchar(128) NOT NULL,
	`sheetName` varchar(128) NOT NULL DEFAULT 'Lipiec',
	`credentialType` varchar(32) NOT NULL,
	`credentialJson` text NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `sheetsConfigs_id` PRIMARY KEY(`id`),
	CONSTRAINT `sheetsConfigs_userId_unique` UNIQUE(`userId`)
);
--> statement-breakpoint
CREATE TABLE `tickets` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`orderNumber` varchar(128) NOT NULL,
	`caseType` varchar(128) NOT NULL,
	`reason` varchar(255) NOT NULL,
	`channel` varchar(32) NOT NULL,
	`rw` varchar(8) NOT NULL,
	`product` varchar(255),
	`notes` text,
	`month` varchar(32) NOT NULL,
	`syncStatus` varchar(32) NOT NULL DEFAULT 'niezsynchronizowane',
	`syncError` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `tickets_id` PRIMARY KEY(`id`)
);
