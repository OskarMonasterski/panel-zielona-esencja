CREATE TABLE `fbaSheetsConfigs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`spreadsheetId` varchar(128) NOT NULL,
	`singlesTabName` varchar(128) NOT NULL DEFAULT 'FBA_Katalog_Pojedyncze',
	`bundlesTabName` varchar(128) NOT NULL DEFAULT 'FBA_Katalog_Zestawy',
	`credentialType` varchar(32) NOT NULL,
	`credentialJson` text NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `fbaSheetsConfigs_id` PRIMARY KEY(`id`),
	CONSTRAINT `fbaSheetsConfigs_userId_unique` UNIQUE(`userId`)
);
